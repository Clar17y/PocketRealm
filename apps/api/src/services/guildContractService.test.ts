import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockPrisma as db } from '../__test__/setup';
import { runAction } from '../utils/actionEffects';
import { generateWeeklyContracts, getActiveContracts, incrementContractProgress, getWeekStart } from './guildContractService';
import type { Prisma } from '@pocketrealm/database';
import { GUILD_CONTRACT_CONSTANTS } from '@pocketrealm/shared';

// Also mock guildService since incrementContractProgress calls addGuildXp and checkGuildAchievementsForAllMembers
vi.mock('./guildService.js', () => ({
  addGuildXp: vi.fn().mockResolvedValue(undefined),
  checkGuildAchievementsForAllMembers: vi.fn().mockResolvedValue(undefined),
}));

const GUILD_ID = 'guild-1';
const NOW = new Date('2026-02-23T12:00:00Z'); // A Monday at noon UTC

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

describe('getWeekStart', () => {
  it('returns Monday 00:00 UTC for a Wednesday', () => {
    const wed = new Date('2026-02-25T15:00:00Z'); // Wednesday
    const start = getWeekStart(wed);
    expect(start.getUTCDay()).toBe(1); // Monday
    expect(start.toISOString()).toBe('2026-02-23T00:00:00.000Z');
  });

  it('returns same Monday for a Monday', () => {
    const mon = new Date('2026-02-23T08:00:00Z');
    const start = getWeekStart(mon);
    expect(start.toISOString()).toBe('2026-02-23T00:00:00.000Z');
  });

  it('returns previous Monday for a Sunday', () => {
    const sun = new Date('2026-03-01T22:00:00Z'); // Sunday
    const start = getWeekStart(sun);
    expect(start.getUTCDay()).toBe(1);
    expect(start.toISOString()).toBe('2026-02-23T00:00:00.000Z');
  });
});

describe('generateWeeklyContracts', () => {
  it('generates 3 contracts with at least 2 categories', async () => {
    db.guild.findUnique.mockResolvedValue({ level: 5 });
    db.guildContract.findMany.mockResolvedValue([]);
    let createCount = 0;
    db.guildContract.create.mockImplementation(() => {
      createCount++;
      return {
        id: `contract-${createCount}`,
        contractKey: 'kill_count',
        targetValue: 2000,
        currentValue: 0,
        status: 'active',
        rewardGuildXp: 300,
        rewardTreasuryTurns: 1000,
        rewardRenown: 100,
        weekStartedAt: NOW,
        expiresAt: new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000),
      };
    });
    db.guildLog.create.mockResolvedValue({});

    const result = await generateWeeklyContracts(GUILD_ID, NOW);
    expect(result).toHaveLength(GUILD_CONTRACT_CONSTANTS.CONTRACTS_PER_WEEK);
    // Otherwise two members who open the page at the same moment both find no contracts
    expect(db.$queryRaw).toHaveBeenCalledBefore(db.guildContract.findMany);
  });

  it('returns empty array if guild not found', async () => {
    db.guild.findUnique.mockResolvedValue(null);
    const result = await generateWeeklyContracts(GUILD_ID, NOW);
    expect(result).toHaveLength(0);
  });
});

describe('getActiveContracts', () => {
  it('returns existing contracts for current week', async () => {
    const weekStart = getWeekStart(NOW);
    db.guildContract.findMany.mockResolvedValue([
      {
        id: 'c1',
        contractKey: 'kill_count',
        targetValue: 2000,
        currentValue: 500,
        status: 'active',
        rewardGuildXp: 300,
        rewardTreasuryTurns: 1000,
        rewardRenown: 100,
        weekStartedAt: weekStart,
        expiresAt: new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000),
      },
    ]);

    const result = await getActiveContracts(GUILD_ID, NOW);
    expect(result).toHaveLength(1);
    expect(result[0].contractKey).toBe('kill_count');
  });

  it('generates new contracts if none found for current week', async () => {
    db.guildContract.findMany.mockResolvedValue([]);
    db.guildContract.updateMany.mockResolvedValue({ count: 0 });
    db.guild.findUnique.mockResolvedValue({ level: 5 });
    let createCount = 0;
    db.guildContract.create.mockImplementation(() => {
      createCount++;
      return {
        id: `c-${createCount}`,
        contractKey: 'craft_items',
        targetValue: 5000,
        currentValue: 0,
        status: 'active',
        rewardGuildXp: 400,
        rewardTreasuryTurns: 800,
        rewardRenown: 150,
        weekStartedAt: NOW,
        expiresAt: new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000),
      };
    });
    db.guildLog.create.mockResolvedValue({});

    const result = await getActiveContracts(GUILD_ID, NOW);
    expect(result).toHaveLength(3);
    expect(db.guildContract.updateMany).toHaveBeenCalled();
  });

  it('takes the contracts that another member has just generated', async () => {
    db.guildContract.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([storedContract(0, 100)]);
    db.guildContract.updateMany.mockResolvedValue({ count: 0 });
    db.guild.findUnique.mockResolvedValue({ level: 5 });

    const result = await getActiveContracts(GUILD_ID, NOW);

    expect(result.map((contract) => contract.id)).toEqual(['c1']);
    expect(db.guildContract.create).not.toHaveBeenCalled();
  });
});

/** A contract that changes as in the database. */
function storedContract(currentValue: number, targetValue: number) {
  const contract = {
    id: 'c1',
    guildId: GUILD_ID,
    contractKey: 'kill_count',
    targetValue,
    currentValue,
    status: 'active',
    rewardGuildXp: 300,
    rewardTreasuryTurns: 1000,
    rewardRenown: 100,
    weekStartedAt: NOW,
    expiresAt: new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000),
  };
  const isMeant = (status: Prisma.GuildContractWhereInput['status']) => (
    typeof status === 'object' ? status.not !== contract.status : status === contract.status
  );
  db.guildContract.findFirst.mockImplementation(async ({ where }: { where: Prisma.GuildContractWhereInput }) => (
    isMeant(where.status) ? { ...contract } : null
  ));
  db.guildContract.update.mockImplementation(async ({ data }: { data: { currentValue: { increment: number } } }) => {
    contract.currentValue += data.currentValue.increment;
    return { ...contract };
  });
  db.guildContract.updateMany.mockImplementation(async ({ where, data }: Prisma.GuildContractUpdateManyArgs) => {
    if (!isMeant(where?.status)) return { count: 0 };
    Object.assign(contract, data);
    return { count: 1 };
  });
  db.guild.update.mockResolvedValue({});
  db.guildLog.create.mockResolvedValue({});
  return contract;
}

describe('incrementContractProgress', () => {
  it('increments progress on matching active contract', async () => {
    const contract = storedContract(100, 2000);

    await incrementContractProgress(GUILD_ID, 'kill_count', 50);
    expect(contract).toMatchObject({ currentValue: 150, status: 'active' });
  });

  it('completes contract when threshold reached', async () => {
    const contract = storedContract(95, 100);

    const { addGuildXp } = await import('./guildService.js');
    await incrementContractProgress(GUILD_ID, 'kill_count', 10);

    // Should use transaction for completion with optimistic lock
    expect(db.$transaction).toHaveBeenCalled();
    expect(db.guildContract.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c1', status: { not: 'completed' } },
      }),
    );
    // Like an officer who replaces the contract, it holds the guild first
    expect(db.$queryRaw).toHaveBeenCalledBefore(db.guildContract.updateMany);
    expect(contract).toMatchObject({ currentValue: 105, status: 'completed' });
    expect(addGuildXp).toHaveBeenCalledWith(GUILD_ID, 300);
  });

  it('keeps all progress that members make at the same time, and completes once', async () => {
    const contract = storedContract(80, 100);

    const { addGuildXp } = await import('./guildService.js');
    await Promise.all(Array.from({ length: 5 }, () => incrementContractProgress(GUILD_ID, 'kill_count', 10)));

    expect(contract).toMatchObject({ currentValue: 130, status: 'completed' });
    expect(addGuildXp).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: 'adds up the progress of an action', before: 80, amounts: [5, 0, 5, 5], after: 95, status: 'active' },
    { name: 'loses the progress of an action after the completion', before: 90, amounts: [5, 7, 5, 5], after: 102, status: 'completed' },
    { name: 'counts progress that is more than enough', before: 90, amounts: [30, 5], after: 120, status: 'completed' },
  ])('$name', async ({ before, amounts, after, status }) => {
    const contract = storedContract(before, 100);

    await runAction('p1', async () => {
      for (const amount of amounts) await incrementContractProgress(GUILD_ID, 'kill_count', amount);
      expect(contract).toMatchObject({ currentValue: before });
    });

    expect(contract).toMatchObject({ currentValue: after, status });
    expect(db.guildContract.update).toHaveBeenCalledTimes(1);
  });

  it('counts progress for the week in which it was made', async () => {
    storedContract(0, 100);
    const [sunday, monday] = [new Date('2026-03-01T23:59:59.990Z'), new Date('2026-03-02T00:00:00.010Z')];

    await runAction('p1', async () => {
      vi.setSystemTime(sunday);
      await incrementContractProgress(GUILD_ID, 'kill_count', 5);
      vi.setSystemTime(monday);
      await incrementContractProgress(GUILD_ID, 'kill_count', 7);
    });

    expect(db.guildContract.findFirst.mock.calls).toMatchObject([
      [{ where: { weekStartedAt: { gte: getWeekStart(sunday), lte: sunday }, expiresAt: { gt: sunday } } }],
      [{ where: { weekStartedAt: { gte: getWeekStart(monday), lte: monday }, expiresAt: { gt: monday } } }],
    ]);
    expect(db.guildContract.update.mock.calls).toMatchObject([
      [{ data: { currentValue: { increment: 5 } } }],
      [{ data: { currentValue: { increment: 7 } } }],
    ]);
  });

  it('counts progress that was made before the contract expired', async () => {
    const contract = storedContract(95, 100);

    await runAction('p1', async () => {
      await incrementContractProgress(GUILD_ID, 'kill_count', 5);
      contract.status = 'expired';
    });

    expect(contract).toMatchObject({ currentValue: 100, status: 'completed' });
  });

  it('does nothing for zero or negative amount', async () => {
    await incrementContractProgress(GUILD_ID, 'kill_count', 0);
    expect(db.guildContract.findFirst).not.toHaveBeenCalled();
  });

  it('does nothing if no matching contract', async () => {
    db.guildContract.findFirst.mockResolvedValue(null);
    await incrementContractProgress(GUILD_ID, 'kill_count', 50);
    expect(db.guildContract.update).not.toHaveBeenCalled();
  });
});
