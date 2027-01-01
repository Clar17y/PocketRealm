import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAME_NUMBERS_MAX_AGE_MS, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

vi.mock('../logger', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));

const AMBUSH = 'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN';

function tableRows(changes: Record<string, number> = {}) {
  return Object.entries({ ...ORIGINAL_GAME_NUMBERS, ...changes }).map(([key, value]) => ({ key, value }));
}

/** The service keeps its last reading in the module, so every test loads it anew. */
async function loadService() {
  vi.resetModules();
  const { mockPrisma } = await import('../__test__/setup.js');
  const { logger } = await import('../logger.js');
  const service = await import('./gameNumbersService.js');
  const findMany = mockPrisma.gameNumber.findMany as ReturnType<typeof vi.fn>;
  findMany.mockReset();
  return { findMany, ...service, logger };
}

describe('getGameNumbers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads all numbers in one query and reuses them until they are too old', async () => {
    const { findMany, getGameNumbers } = await loadService();
    findMany.mockResolvedValueOnce(tableRows({ [AMBUSH]: 0.03 }));
    findMany.mockResolvedValueOnce(tableRows({ [AMBUSH]: 0.02 }));

    expect((await getGameNumbers())[AMBUSH]).toBe(0.03);
    vi.advanceTimersByTime(GAME_NUMBERS_MAX_AGE_MS - 1);
    expect((await getGameNumbers())[AMBUSH]).toBe(0.03);
    expect(findMany).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect((await getGameNumbers())[AMBUSH]).toBe(0.02);
    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('counts the age from the start of a slow query', async () => {
    const { findMany, getGameNumbers } = await loadService();
    findMany.mockImplementationOnce(async () => {
      vi.advanceTimersByTime(GAME_NUMBERS_MAX_AGE_MS);
      return tableRows({ [AMBUSH]: 0.03 });
    });
    findMany.mockResolvedValueOnce(tableRows({ [AMBUSH]: 0.02 }));

    expect((await getGameNumbers())[AMBUSH]).toBe(0.03);
    expect((await getGameNumbers())[AMBUSH]).toBe(0.02);
  });

  it('shares one query between simultaneous actions', async () => {
    const { findMany, getGameNumbers } = await loadService();
    findMany.mockResolvedValue(tableRows());

    await Promise.all([getGameNumbers(), getGameNumbers(), getGameNumbers()]);

    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('uses the original number for a missing or forbidden one and says so', async () => {
    const { findMany, getGameNumbers, logger } = await loadService();
    findMany.mockResolvedValue([{ key: AMBUSH, value: 5 }, { key: 'UNKNOWN', value: 1 }]);

    expect(await getGameNumbers()).toEqual(ORIGINAL_GAME_NUMBERS);
    expect(logger.warn).toHaveBeenCalledWith(
      { keys: Object.keys(ORIGINAL_GAME_NUMBERS) },
      expect.any(String),
    );
  });

  it('uses the original numbers while the table does not exist', async () => {
    const { findMany, getGameNumbers } = await loadService();
    findMany.mockRejectedValue(Object.assign(new Error('no table'), { code: 'P2021' }));

    expect(await getGameNumbers()).toEqual(ORIGINAL_GAME_NUMBERS);
  });

  it('keeps the last numbers when a query fails and tries again later', async () => {
    const { findMany, getGameNumbers, logger } = await loadService();
    findMany.mockResolvedValueOnce(tableRows({ [AMBUSH]: 0.03 }));
    findMany.mockRejectedValueOnce(new Error('connection lost'));
    findMany.mockResolvedValueOnce(tableRows({ [AMBUSH]: 0.02 }));

    await getGameNumbers();
    vi.advanceTimersByTime(GAME_NUMBERS_MAX_AGE_MS);
    expect((await getGameNumbers())[AMBUSH]).toBe(0.03);
    expect((await getGameNumbers())[AMBUSH]).toBe(0.03);
    expect(findMany).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(GAME_NUMBERS_MAX_AGE_MS);
    expect((await getGameNumbers())[AMBUSH]).toBe(0.02);
  });

  it('refuses to guess when the first query fails, and recovers with the next action', async () => {
    const { findMany, getGameNumbers } = await loadService();
    findMany.mockRejectedValueOnce(new Error('connection lost'));
    findMany.mockResolvedValueOnce(tableRows({ [AMBUSH]: 0.03 }));

    await expect(getGameNumbers()).rejects.toThrow('connection lost');
    expect((await getGameNumbers())[AMBUSH]).toBe(0.03);
  });
});

describe('readStaticDataRevision', () => {
  it('asks each time and only for this number', async () => {
    const { findMany, readStaticDataRevision } = await loadService();
    findMany.mockResolvedValueOnce([{ key: 'STATIC_DATA_REVISION', value: 7 }]);
    findMany.mockResolvedValueOnce([{ key: 'STATIC_DATA_REVISION', value: 8 }]);

    expect([await readStaticDataRevision(), await readStaticDataRevision()]).toEqual([7, 8]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { key: 'STATIC_DATA_REVISION' } }));
  });

  it('is the original one while the table does not exist', async () => {
    const { findMany, readStaticDataRevision } = await loadService();
    findMany.mockRejectedValue(Object.assign(new Error('no table'), { code: 'P2021' }));

    expect(await readStaticDataRevision()).toBe(ORIGINAL_GAME_NUMBERS.STATIC_DATA_REVISION);
  });
});
