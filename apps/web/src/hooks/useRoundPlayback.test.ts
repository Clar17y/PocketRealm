import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRoundPlayback } from './useRoundPlayback';

const ROUND_MS = 1000;

function renderPlayback(total: number, lastRoundMs?: number) {
  const { result, rerender } = renderHook(
    (rounds: number) => useRoundPlayback(rounds, ROUND_MS, lastRoundMs),
    { initialProps: total },
  );
  const now = () => [result.current.shown, result.current.isPlaying];
  const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  return { rerender, now, pass, skip: () => act(() => result.current.skip()) };
}

describe('useRoundPlayback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows new rounds one after the other', () => {
    const { rerender, now, pass } = renderPlayback(0);
    expect(now()).toEqual([0, false]);

    rerender(2);
    expect(now()).toEqual([1, true]);
    pass(ROUND_MS);
    expect(now()).toEqual([2, true]);
    pass(ROUND_MS);
    expect(now()).toEqual([2, false]);
  });

  it('does not play what was there at the beginning', () => {
    const { rerender, now } = renderPlayback(3);
    expect(now()).toEqual([3, false]);

    rerender(4);
    expect(now()).toEqual([4, true]);
  });

  it('skips to the end', () => {
    const { rerender, now, skip } = renderPlayback(0);
    rerender(5);
    skip();
    expect(now()).toEqual([5, false]);
  });

  it('can show the last round for longer', () => {
    const { rerender, now, pass } = renderPlayback(0, ROUND_MS * 2);
    rerender(2);
    pass(ROUND_MS);
    expect(now()).toEqual([2, true]);
    pass(ROUND_MS);
    expect(now()).toEqual([2, true]);
    pass(ROUND_MS);
    expect(now()).toEqual([2, false]);
  });

  it('plays the next fight from its first round', () => {
    const { rerender, now } = renderPlayback(5);
    rerender(0);
    expect(now()).toEqual([0, false]);
    rerender(3);
    expect(now()).toEqual([1, true]);
  });
});
