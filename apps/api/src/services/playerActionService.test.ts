import type { MemoryPlan } from '@pocketrealm/database';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockPrisma } from '../__test__/setup';
import { afterCommit, atOnce, isInMemory, togetherAfterCommit } from '../utils/actionEffects';
import { inOneGo } from './playerActionService';

const conflict = Object.assign(new Error('Somebody else has changed the rows'), { code: 'P2034' });

/** What happened, in this order. */
let events: string[];

/** Like the direct client: the changes are saved when the work is done. */
function keepRowsInMemory(save: () => void = () => { events.push('saved'); }) {
  mockPrisma.$inMemory = vi.fn(async (_plan: unknown, work: () => Promise<unknown>) => {
    const result = await work();
    save();
    return result;
  });
}

const note = (event: string) => () => { events.push(event); };

beforeEach(() => {
  vi.clearAllMocks();
  events = [];
});

afterEach(() => {
  delete mockPrisma.$inMemory;
});

describe('inOneGo', () => {
  it('loads the rows of the player and returns the result of the work', async () => {
    keepRowsInMemory();

    expect(await inOneGo('p1', async () => (isInMemory() ? 'in memory' : 'step by step'))).toBe('in memory');
    expect(mockPrisma.$inMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: ['player', 'p1'],
        own: expect.objectContaining({ player: { id: 'p1' }, item: { ownerId: 'p1' } }),
        guarded: { item: { ownerId: 'p1', inStash: false, equipment: { none: {} } } },
      }),
      expect.any(Function),
    );
    expect(isInMemory()).toBe(false);
  });

  it('uses no copies that are older than the rows, for example of a zone that is new', async () => {
    keepRowsInMemory();
    await inOneGo('p1', async () => undefined);
    const { version } = mockPrisma.$inMemory.mock.calls[0][0].copies;

    for (const revision of [7, 8]) {
      mockPrisma.gameNumber.findMany.mockResolvedValueOnce([{ key: 'STATIC_DATA_REVISION', value: revision }]);
      expect(await version()).toBe(revision);
    }
  });

  it('loads what only a fight needs as soon as an action expects one, and starts again with it', async () => {
    keepRowsInMemory();
    const work = vi.fn(async (expectFights: () => void) => {
      await afterCommit(note('message'));
      expectFights();
      return 'fought';
    });

    expect(await inOneGo('p1', work, { fightsAreRare: true })).toBe('fought');
    expect(await inOneGo('p1', work)).toBe('fought');

    const [first, second, always] = mockPrisma.$inMemory.mock.calls.map(([{ own }]: [MemoryPlan]) => own);
    expect(first).toMatchObject({ player: { id: 'p1' }, item: { ownerId: 'p1', inStash: false } });
    expect(first).not.toHaveProperty('playerBestiary');
    expect(second).toMatchObject({ player: { id: 'p1' }, item: { ownerId: 'p1' }, playerBestiary: { playerId: 'p1' } });
    expect(always).toEqual(second);
    expect(work).toHaveBeenCalledTimes(3);
    expect(events).toEqual(['saved', 'message', 'saved', 'message']);
  });

  it('tries three times with a fight, however often it has tried without one', async () => {
    let isFight = false;
    const work = vi.fn(async (expectFights: () => void) => {
      if (isFight) expectFights();
      isFight = true;
    });
    keepRowsInMemory(() => { throw conflict; });

    await expect(inOneGo('p1', work, { fightsAreRare: true })).rejects.toMatchObject({ statusCode: 409 });
    expect(work).toHaveBeenCalledTimes(4);
  });

  it('works step by step with a client that keeps nothing in memory', async () => {
    const result = await inOneGo('p1', async () => {
      await afterCommit(note('message'));
      await togetherAfterCommit('xp', 10, (amounts) => { events.push(`xp ${amounts.join('+')}`); });
      await atOnce(async () => { events.push('at once'); });
      events.push('done');
      return isInMemory();
    });

    expect(result).toBe(false);
    expect(events).toEqual(['message', 'xp 10', 'at once', 'done']);
  });

  it('is part of the action that is already running', async () => {
    keepRowsInMemory();

    await inOneGo('p1', () => inOneGo('p1', () => afterCommit(note('message'))));

    expect(mockPrisma.$inMemory).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['saved', 'message']);
  });

  it('starts again if somebody else has changed the same rows, without the effects of the lost attempt', async () => {
    let attempts = 0;
    keepRowsInMemory(() => {
      if (attempts < 3) throw conflict;
      events.push('saved');
    });

    const result = await inOneGo('p1', async () => {
      attempts++;
      await afterCommit(note(`message ${attempts}`));
      return attempts;
    });

    expect(result).toBe(3);
    expect(events).toEqual(['saved', 'message 3']);
  });

  it.each([
    ['PLAYER_STATE_CHANGED', conflict],
    ['TURN_STATE_CHANGED', Object.assign(new Error('Somebody else has changed the turns'), { code: 'P2034', meta: { modelName: 'TurnBank' } })],
  ])('gives up after three attempts with %s', async (code, error) => {
    keepRowsInMemory(() => { throw error; });
    const work = vi.fn(() => afterCommit(note('message')));

    await expect(inOneGo('p1', work)).rejects.toMatchObject({ statusCode: 409, code });
    expect(work).toHaveBeenCalledTimes(3);
    expect(events).toEqual([]);
  });

  it('fails with the error of the work and does not try again', async () => {
    keepRowsInMemory();

    await expect(inOneGo('p1', async () => {
      await afterCommit(note('message'));
      throw new Error('Not enough turns');
    })).rejects.toThrow('Not enough turns');

    expect(mockPrisma.$inMemory).toHaveBeenCalledTimes(1);
    expect(events).toEqual([]);
  });

  it('lets actions of the same player wait for each other, but not those of others', async () => {
    keepRowsInMemory(() => {});
    let finish!: () => void;
    const act = (playerId: string, name: string, until?: Promise<void>) => inOneGo(playerId, async () => {
      events.push(`${name} starts`);
      await until;
      events.push(`${name} ends`);
      if (name === 'first') throw new Error('Not enough turns');
    });

    const first = act('p1', 'first', new Promise((resolve) => { finish = resolve; }));
    const second = act('p1', 'second');
    await act('p2', 'other');
    finish();
    await expect(first).rejects.toThrow('Not enough turns');
    await second;

    expect(events.filter((event) => !event.startsWith('other'))).toEqual(['first starts', 'first ends', 'second starts', 'second ends']);
    expect(events.indexOf('other ends')).toBeLessThan(events.indexOf('first ends'));
  });
});
