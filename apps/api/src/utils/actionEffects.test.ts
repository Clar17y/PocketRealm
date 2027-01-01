import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockPrisma } from '../__test__/setup';
import { logger } from '../logger';
import { afterCommit, announce, atOnce, isInMemory, runAction, togetherAfterCommit } from './actionEffects';

/** What happened, in this order. */
let events: string[];

const note = (event: string) => () => { events.push(event); };

/** An action that saves its changes when the work is done. */
function act<T>(work: () => Promise<T>): Promise<T> {
  return runAction('p1', async () => {
    const result = await work();
    events.push('saved');
    return result;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  events = [];
});

afterEach(() => {
  delete mockPrisma.$atOnce;
});

describe('runAction', () => {
  it('returns the result of the action, whose rows are in memory until its end', async () => {
    expect(await act(async () => isInMemory())).toBe(true);
    expect(isInMemory()).toBe(false);
  });

  it('fails with the error of the action, without its effects', async () => {
    let late: Promise<void> | undefined;

    await expect(act(async () => {
      await afterCommit(note('effect'));
      await announce(note('message'));
      late = new Promise((resolve) => setTimeout(resolve)).then(async () => {
        await afterCommit(note('late effect'));
        // The rows are not in memory any more.
        expect(isInMemory()).toBe(false);
      });
      throw new Error('Not enough turns');
    })).rejects.toThrow('Not enough turns');
    await late;

    expect(events).toEqual([]);
  });
});

describe('afterCommit', () => {
  it('happens at once outside of an action', async () => {
    await afterCommit(note('effect'));
    expect(events).toEqual(['effect']);
  });

  it('keeps the order, and a failure changes nothing for the others or the action', async () => {
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});

    const result = await act(async () => {
      await afterCommit(note('first'));
      await afterCommit(() => { throw new Error('No connection'); });
      await afterCommit(note('last'));
      return 'result';
    });

    expect(result).toBe('result');
    expect(events).toEqual(['saved', 'first', 'last']);
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('leaves for the end what comes last', async () => {
    await act(async () => {
      await afterCommit(note('last'), true);
      await afterCommit(async () => {
        await new Promise((resolve) => setTimeout(resolve));
        events.push('slow');
      });
    });

    expect(events).toEqual(['saved', 'slow', 'last']);
  });

  it('happens at once if the action is over', async () => {
    let late: Promise<void> | undefined;

    await act(async () => {
      late = new Promise((resolve) => setTimeout(resolve, 5)).then(() => afterCommit(note('late effect')));
    });
    await late;

    expect(events).toEqual(['saved', 'late effect']);
  });
});

describe('togetherAfterCommit', () => {
  const add = (key: string, amount: number) =>
    togetherAfterCommit(key, amount, (amounts) => { events.push(`${key} ${amounts.join('+')}`); });

  it('happens once for each key, with all its values', async () => {
    await act(async () => {
      await add('xp', 10);
      await add('gold', 1);
      await add('xp', 20);
    });

    expect(events).toEqual(['saved', 'xp 10+20', 'gold 1']);
  });

  it('happens for each value outside of an action', async () => {
    await add('xp', 10);
    await add('xp', 20);
    expect(events).toEqual(['xp 10', 'xp 20']);
  });
});

describe('announce', () => {
  it('sends the messages one after the other when the changes are saved, and nobody waits for them', async () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    let arrive!: () => void;
    const arrival = new Promise<void>((resolve) => { arrive = resolve; });

    await act(async () => {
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
    mockPrisma.$atOnce = vi.fn((work: () => Promise<unknown>) => work());

    await act(async () => {
      await afterCommit(note('effect'));
      expect(await atOnce(async () => {
        await afterCommit(note('effect at once'));
        return isInMemory();
      })).toBe(false);
      expect(isInMemory()).toBe(true);
    });

    expect(mockPrisma.$atOnce).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['effect at once', 'saved', 'effect']);
  });
});
