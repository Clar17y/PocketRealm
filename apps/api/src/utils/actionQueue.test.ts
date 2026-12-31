import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_QUEUED_ACTIONS, MAX_RUN_MS, MAX_WAIT_MS, runInTurn } from './actionQueue';

/** An action that runs until the test ends it. */
function openAction() {
  let end!: () => void;
  const ended = new Promise<void>((resolve) => {
    end = resolve;
  });
  const action = vi.fn(() => ended);
  return { action, end };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

describe('runInTurn', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives back what the action returns', async () => {
    await expect(runInTurn('ann', async () => 7)).resolves.toBe(7);
  });

  it('starts an action at once if nothing else runs', () => {
    const { action, end } = openAction();
    void runInTurn('ann', action);

    expect(action).toHaveBeenCalledTimes(1);
    end();
  });

  it('starts the next action only after the last one, in the order in which they came', async () => {
    vi.useFakeTimers();
    const [first, second, third] = [openAction(), openAction(), openAction()];
    const all = [first, second, third].map(({ action }) => runInTurn('ann', action));

    await settle();
    expect(second.action).not.toHaveBeenCalled();

    first.end();
    await settle();
    expect(second.action).toHaveBeenCalledTimes(1);
    expect(third.action).not.toHaveBeenCalled();

    second.end();
    await settle();
    expect(third.action).toHaveBeenCalledTimes(1);

    third.end();
    await Promise.all(all);
  });

  it('lets two accounts act at the same time', () => {
    const [ann, ben] = [openAction(), openAction()];
    void runInTurn('ann', ann.action);
    void runInTurn('ben', ben.action);

    expect(ben.action).toHaveBeenCalledTimes(1);
    ann.end();
    ben.end();
  });

  it('goes on after an action that fails', async () => {
    const failing = runInTurn('ann', async () => {
      throw new Error('broken');
    });
    const next = runInTurn('ann', async () => 'done');

    await expect(failing).rejects.toThrow('broken');
    await expect(next).resolves.toBe('done');
  });

  it('refuses an action that has waited too long, and never runs it later', async () => {
    vi.useFakeTimers();
    const [first, second] = [openAction(), openAction()];
    const running = runInTurn('ann', first.action);
    const refused = expect(runInTurn('ann', second.action)).rejects.toMatchObject({
      statusCode: 503,
      code: 'ACTION_BUSY',
    });

    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS);
    await refused;

    first.end();
    await running;
    await settle();
    expect(second.action).not.toHaveBeenCalled();
  });

  it('keeps later actions waiting for the running one after another one has given up', async () => {
    vi.useFakeTimers();
    const [first, late] = [openAction(), openAction()];
    const running = runInTurn('ann', first.action);
    const refused = expect(runInTurn('ann', async () => undefined)).rejects.toMatchObject({ code: 'ACTION_BUSY' });
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS);
    await refused;

    const waiting = runInTurn('ann', late.action);
    await settle();
    expect(late.action).not.toHaveBeenCalled();

    first.end();
    await settle();
    expect(late.action).toHaveBeenCalledTimes(1);

    late.end();
    await Promise.all([running, waiting]);
  });

  it('does not lock an account whose action never ends', async () => {
    vi.useFakeTimers();
    void runInTurn('stuck', () => new Promise<void>(() => undefined));

    await vi.advanceTimersByTimeAsync(MAX_RUN_MS - 1);
    const next = runInTurn('stuck', async () => 'done');
    await vi.advanceTimersByTimeAsync(1);

    await expect(next).resolves.toBe('done');
  });

  it('refuses at once when too many actions wait, and takes new ones when they are done', async () => {
    const { action, end } = openAction();
    const accepted = Array.from({ length: MAX_QUEUED_ACTIONS }, () => runInTurn('ann', action));

    await expect(runInTurn('ann', action)).rejects.toMatchObject({ statusCode: 503, code: 'ACTION_BUSY' });

    end();
    await Promise.all(accepted);
    expect(action).toHaveBeenCalledTimes(MAX_QUEUED_ACTIONS);
    await expect(runInTurn('ann', async () => 'again')).resolves.toBe('again');
  });
});
