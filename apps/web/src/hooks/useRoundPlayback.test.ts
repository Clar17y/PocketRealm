import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRoundPlayback } from './useRoundPlayback';

const ROUND_MS = 1000;

function renderPlayback(total: number) {
  const { result, rerender } = renderHook((rounds: number) => useRoundPlayback(rounds, ROUND_MS), { initialProps: total });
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
});
