import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

const getGameNumbers = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ getGameNumbers }));

const AMBUSH = 'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN';
const NETWORK_ERROR = { error: { message: 'Network error', code: 'NETWORK_ERROR' } };

/** The hook keeps the last answer in its module, so every test loads it anew. */
async function loadHook() {
  vi.resetModules();
  return (await import('./useGameNumbers')).useGameNumbers;
}

describe('useGameNumbers', () => {
  beforeEach(() => {
    getGameNumbers.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts with the original numbers and takes the ones of the server for all users at once', async () => {
    const useGameNumbers = await loadHook();
    getGameNumbers.mockResolvedValue({ data: { numbers: { [AMBUSH]: 0.03 } } });

    const first = renderHook(() => useGameNumbers());
    const second = renderHook(() => useGameNumbers());
    expect(first.result.current).toEqual(ORIGINAL_GAME_NUMBERS);

    await waitFor(() => expect(first.result.current[AMBUSH]).toBe(0.03));
    expect(second.result.current[AMBUSH]).toBe(0.03);
    expect(getGameNumbers).toHaveBeenCalledTimes(1);
  });

  it('keeps the original number in place of one that is not allowed', async () => {
    const useGameNumbers = await loadHook();
    const raidLevel = 'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1';
    getGameNumbers.mockResolvedValue({ data: { numbers: { [AMBUSH]: 7, [raidLevel]: 15 } } });

    const { result } = renderHook(() => useGameNumbers());

    await waitFor(() => expect(result.current[raidLevel]).toBe(15));
    expect(result.current[AMBUSH]).toBe(ORIGINAL_GAME_NUMBERS[AMBUSH]);
  });

  it('asks again after a minute, and keeps the last numbers when that fails', async () => {
    vi.useFakeTimers();
    const useGameNumbers = await loadHook();
    getGameNumbers.mockResolvedValueOnce({ data: { numbers: { [AMBUSH]: 0.03 } } });
    getGameNumbers.mockResolvedValueOnce(NETWORK_ERROR);
    getGameNumbers.mockResolvedValueOnce({ data: { numbers: { [AMBUSH]: 0.02 } } });
    const openPage = async () => {
      const { result, unmount } = renderHook(() => useGameNumbers());
      await act(async () => {});
      unmount();
      return result.current[AMBUSH];
    };

    expect(await openPage()).toBe(0.03);
    vi.advanceTimersByTime(59_999);
    expect(await openPage()).toBe(0.03);
    expect(getGameNumbers).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(await openPage()).toBe(0.03);
    expect(await openPage()).toBe(0.02);
    expect(getGameNumbers).toHaveBeenCalledTimes(3);
  });
});
