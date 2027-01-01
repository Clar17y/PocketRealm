import { renderHook, act } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTravelActions } from './useTravelActions';

const apiMock = vi.hoisted(() => ({
  claimLoot: vi.fn(),
  travelToZone: vi.fn(),
}));

vi.mock('@/lib/api', () => apiMock);

function buildHook({
  pendingLootSession = { sessionId: 'session-1', sessionIds: ['session-1', 'session-2'] } as Parameters<typeof useTravelActions>[0]['pendingLootSession'],
  reloadPendingLootSession = vi.fn().mockResolvedValue(undefined),
} = {}) {
  const clearPendingLootSession = vi.fn();
  const setActionError = vi.fn();
  const meetRoadScene = vi.fn();
  const pushLog = vi.fn();

  const hook = renderHook(() => useTravelActions({
    hpStateRef: { current: { currentHp: 100, maxHp: 100 } } as never,
    activeZoneId: 'zone-a',
    zones: [
      { id: 'zone-a', name: 'Town', zoneType: 'town' },
      { id: 'zone-b', name: 'Forest', zoneType: 'wilds' },
      { id: 'zone-c', name: 'Cave', zoneType: 'wilds' },
    ],
    zoneConnections: [
      { fromId: 'zone-a', toId: 'zone-b', explorationThreshold: 0 },
      { fromId: 'zone-b', toId: 'zone-c', explorationThreshold: 0 },
    ],
    runAction: async (_name, fn) => { await fn(); },
    pushLog,
    setTurns: vi.fn(),
    setActiveZoneId: vi.fn(),
    setActionError,
    setPlaybackActive: vi.fn(),
    stateSetters: {} as never,
    advanceTutorial: vi.fn(),
    refreshCraftingRecipes: vi.fn().mockResolvedValue(undefined),
    loadAll: vi.fn().mockResolvedValue(undefined),
    pendingLootSession,
    clearPendingLootSession,
    reloadPendingLootSession,
    pendingLootQueueRef: { current: [] },
    activateNextQueuedLoot: vi.fn().mockResolvedValue(undefined),
    logDurabilityWarnings: vi.fn(),
    meetRoadScene,
  }));

  return {
    ...hook,
    clearPendingLootSession,
    reloadPendingLootSession,
    setActionError,
    meetRoadScene,
    pushLog,
  };
}

function buildHookWithManagedPendingLoot({
  initialPendingLootSession = { sessionId: 'session-1', sessionIds: ['session-1', 'session-2'] },
  reloadPendingLootSession = vi.fn().mockResolvedValue(undefined),
} = {}) {
  const setActionError = vi.fn();
  const activateNextQueuedLoot = vi.fn().mockResolvedValue(undefined);
  const pendingLootQueueRef = { current: [] as string[] };

  const hook = renderHook(() => {
    const [pendingLootSession, setPendingLootSession] = useState(initialPendingLootSession);

    const actions = useTravelActions({
      hpStateRef: { current: { currentHp: 100, maxHp: 100 } } as never,
      activeZoneId: 'zone-a',
      zones: [{ id: 'zone-a', name: 'Town', zoneType: 'town' }, { id: 'zone-b', name: 'Forest', zoneType: 'wilds' }],
      zoneConnections: [{ fromId: 'zone-a', toId: 'zone-b', explorationThreshold: 0 }],
      runAction: async (_name, fn) => { await fn(); },
      pushLog: vi.fn(),
      setTurns: vi.fn(),
      setActiveZoneId: vi.fn(),
      setActionError,
      setPlaybackActive: vi.fn(),
      stateSetters: {} as never,
      advanceTutorial: vi.fn(),
      refreshCraftingRecipes: vi.fn().mockResolvedValue(undefined),
      loadAll: vi.fn().mockResolvedValue(undefined),
      pendingLootSession,
      clearPendingLootSession: () => setPendingLootSession(null),
      reloadPendingLootSession,
      pendingLootQueueRef,
      activateNextQueuedLoot,
      logDurabilityWarnings: vi.fn(),
      meetRoadScene: vi.fn(),
    });

    return {
      ...actions,
      pendingLootSession,
    };
  });

  return {
    ...hook,
    activateNextQueuedLoot,
    pendingLootQueueRef,
    reloadPendingLootSession,
    setActionError,
  };
}

describe('useTravelActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the loot bundle retryable when abandoning loot fails mid-bundle', async () => {
    apiMock.claimLoot
      .mockResolvedValueOnce({ data: { success: true } })
      .mockResolvedValueOnce({ error: { message: 'Loot claim failed', code: 'NETWORK_ERROR' } });

    const hook = buildHook();

    await act(async () => {
      await hook.result.current.handleTravelToZone('zone-b');
    });

    await act(async () => {
      await hook.result.current.abandonLootAndTravel();
    });

    expect(hook.clearPendingLootSession).not.toHaveBeenCalled();
    expect(hook.reloadPendingLootSession).toHaveBeenCalledTimes(1);
    expect(apiMock.travelToZone).not.toHaveBeenCalled();
  });

  it('still reports the discard failure when refresh recovery also throws', async () => {
    apiMock.claimLoot
      .mockResolvedValueOnce({ data: { success: true } })
      .mockResolvedValueOnce({ error: { message: 'Loot claim failed', code: 'NETWORK_ERROR' } });

    const hook = buildHook({
      reloadPendingLootSession: vi.fn().mockRejectedValue(new Error('Refresh failed')),
    });

    await act(async () => {
      await hook.result.current.handleTravelToZone('zone-b');
    });

    await act(async () => {
      await hook.result.current.abandonLootAndTravel();
    });

    expect(hook.setActionError).toHaveBeenCalledWith('Loot claim failed');
    expect(apiMock.travelToZone).not.toHaveBeenCalled();
  });

  it('travels after the bundle is fully abandoned', async () => {
    apiMock.claimLoot
      .mockResolvedValueOnce({ data: { success: true } })
      .mockResolvedValueOnce({ data: { success: true } });
    apiMock.travelToZone.mockResolvedValueOnce({
      data: {
        turns: { currentTurns: 9 },
        zone: { id: 'zone-b', name: 'Forest', zoneType: 'wilds' },
        events: [],
        aborted: false,
        refundedTurns: 0,
        travelCost: 0,
        stateUpdates: {},
      },
    });

    const hook = buildHook();

    await act(async () => {
      await hook.result.current.handleTravelToZone('zone-b');
    });

    await act(async () => {
      await hook.result.current.abandonLootAndTravel();
    });

    expect(hook.clearPendingLootSession).toHaveBeenCalledTimes(1);
    expect(hook.reloadPendingLootSession).not.toHaveBeenCalled();
    expect(apiMock.travelToZone).toHaveBeenCalledWith('zone-b');
  });

  it('activates newly queued overflow loot after abandon-and-travel clears the current bundle', async () => {
    apiMock.claimLoot
      .mockResolvedValueOnce({ data: { success: true } })
      .mockResolvedValueOnce({ data: { success: true } });
    apiMock.travelToZone.mockResolvedValueOnce({
      data: {
        turns: { currentTurns: 9 },
        zone: { id: 'zone-b', name: 'Forest', zoneType: 'wilds' },
        events: [],
        aborted: false,
        refundedTurns: 0,
        travelCost: 0,
        pendingLootSessionId: 'session-3',
        stateUpdates: {},
      },
    });

    const hook = buildHookWithManagedPendingLoot();

    await act(async () => {
      await hook.result.current.handleTravelToZone('zone-b');
    });

    expect(hook.result.current.confirmAbandonLoot).toEqual({ travelZoneId: 'zone-b' });

    await act(async () => {
      await hook.result.current.abandonLootAndTravel();
    });

    expect(apiMock.travelToZone).toHaveBeenCalledWith('zone-b');
    expect(hook.pendingLootQueueRef.current).toContain('session-3');
    expect(hook.activateNextQueuedLoot).toHaveBeenCalledTimes(1);
  });

  const hop = (id: string, more: object) => ({
    data: {
      turns: { currentTurns: 9 },
      zone: { id, name: id, zoneType: 'wilds' },
      events: [],
      aborted: false,
      refundedTurns: 0,
      travelCost: 50,
      stateUpdates: {},
      ...more,
    },
  });

  it('travels on to the next stop', async () => {
    apiMock.travelToZone
      .mockResolvedValueOnce(hop('zone-b', {}))
      .mockResolvedValueOnce(hop('zone-c', { roadScene: { key: 'toll' } }));
    const hook = buildHook({ pendingLootSession: null });

    await act(async () => { await hook.result.current.handleTravelToZone('zone-c'); });
    await act(async () => { await hook.result.current.handleTravelPlaybackComplete(); });
    expect(apiMock.travelToZone.mock.calls).toEqual([['zone-b'], ['zone-c']]);
    expect(hook.meetRoadScene).not.toHaveBeenCalled();

    await act(async () => { await hook.result.current.handleTravelPlaybackComplete(); });
    expect(hook.meetRoadScene.mock.calls).toEqual([[{ key: 'toll' }]]);
  });

  it.each(['handleTravelPlaybackComplete', 'handleTravelPlaybackSkip'] as const)(
    'ends the route at a stop with a road scene, because travelling on would end the scene (%s)',
    async (finish) => {
      apiMock.travelToZone.mockResolvedValueOnce(hop('zone-b', { roadScene: { key: 'toll' } }));
      const hook = buildHook({ pendingLootSession: null });

      await act(async () => { await hook.result.current.handleTravelToZone('zone-c'); });
      await act(async () => { await hook.result.current[finish](); });

      expect(apiMock.travelToZone).toHaveBeenCalledTimes(1);
      expect(hook.meetRoadScene.mock.calls).toEqual([[{ key: 'toll' }]]);
      expect(hook.pushLog).toHaveBeenLastCalledWith(expect.objectContaining({ message: 'You stop here on the way to Cave.' }));
    },
  );
});
