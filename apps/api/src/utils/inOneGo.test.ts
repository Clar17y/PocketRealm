import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockPrisma } from '../__test__/setup';
import { logger } from '../logger';
import { afterCommit, announce, atOnce, inOneGo, isInMemory, togetherAfterCommit } from './inOneGo';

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
  delete mockPrisma.$atOnce;
});

describe('inOneGo', () => {
  it('loads the rows of the player and returns the result of the work', async () => {
    keepRowsInMemory();

    expect(await inOneGo('p1', async () => (isInMemory() ? 'in memory' : 'step by step'))).toBe('in memory');
    expect(mockPrisma.$inMemory).toHaveBeenCalledWith(
      expect.objectContaining({ own: expect.objectContaining({ player: { id: 'p1' }, item: { ownerId: 'p1' } }) }),
      expect.any(Function),
    );
    expect(isInMemory()).toBe(false);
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

  it('fails with the error of the work, without its effects', async () => {
    keepRowsInMemory();
    let late: Promise<void> | undefined;

    await expect(inOneGo('p1', async () => {
      await afterCommit(note('effect'));
      await announce(note('message'));
      late = new Promise((resolve) => setTimeout(resolve)).then(() => afterCommit(note('late message')));
      throw new Error('Not enough turns');
    })).rejects.toThrow('Not enough turns');
    await late;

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

describe('afterCommit', () => {
  it('happens at once outside of an action', async () => {
    await afterCommit(note('message'));
    expect(events).toEqual(['message']);
  });

  it('keeps the order, and a failure changes nothing for the others or the action', async () => {
    keepRowsInMemory();
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});

    const result = await inOneGo('p1', async () => {
      await afterCommit(note('first'));
      await afterCommit(() => { throw new Error('No connection'); });
      await afterCommit(note('last'));
      return 'result';
    });

    expect(result).toBe('result');
    expect(events).toEqual(['saved', 'first', 'last']);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('happens at once if the action is over', async () => {
    keepRowsInMemory();
    let late: Promise<void> | undefined;

    await inOneGo('p1', async () => {
      late = new Promise((resolve) => setTimeout(resolve, 5)).then(() => afterCommit(note('late message')));
    });
    await late;

    expect(events).toEqual(['saved', 'late message']);
  });
});

describe('togetherAfterCommit', () => {
  it('happens once for each key, with all its values', async () => {
    keepRowsInMemory();
    const add = (key: string, amount: number) =>
      togetherAfterCommit(key, amount, (amounts) => { events.push(`${key} ${amounts.join('+')}`); });

    await inOneGo('p1', async () => {
      await add('xp', 10);
      await add('gold', 1);
      await add('xp', 20);
    });

    expect(events).toEqual(['saved', 'xp 10+20', 'gold 1']);
  });
});

describe('announce', () => {
  it('sends the messages one after the other when the changes are saved, and nobody waits for them', async () => {
    keepRowsInMemory();
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    let arrive!: () => void;
    const arrival = new Promise<void>((resolve) => { arrive = resolve; });

    await inOneGo('p1', async () => {
      await announce(async () => {
        await arrival;
        events.push('first');
        throw new Error('No connection');
      });
      await announce(note('second'));
      await afterCommit(note('effect'));
    });
    events.push('done');
    arrive();
    await vi.waitFor(() => expect(events).toContain('second'));

    expect(events).toEqual(['saved', 'effect', 'done', 'first', 'second']);
  });

  it('sends the message now outside of an action, and the caller hears of a failure', async () => {
    await announce(note('message'));
    expect(events).toEqual(['message']);
    await expect(announce(() => { throw new Error('No connection'); })).rejects.toThrow('No connection');
  });
});

describe('atOnce', () => {
  it('is not part of the action', async () => {
    keepRowsInMemory();
    mockPrisma.$atOnce = vi.fn((work: () => Promise<unknown>) => work());

    await inOneGo('p1', async () => {
      await afterCommit(note('message'));
      expect(await atOnce(async () => {
        await afterCommit(note('message at once'));
        return isInMemory();
      })).toBe(false);
      expect(isInMemory()).toBe(true);
    });

    expect(mockPrisma.$atOnce).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['message at once', 'saved', 'message']);
  });
});
