import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS, type RoadSceneData, type RoadSceneResult } from '@pocketrealm/shared';
import { useRoadScene } from './useRoadScene';

const apiMock = vi.hoisted(() => ({ chooseInRoadScene: vi.fn(), getWaitingRoadScene: vi.fn() }));
const numbersMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => apiMock);
vi.mock('@/hooks/useGameNumbers', () => ({ useGameNumbers: numbersMock }));

const scene: RoadSceneData = {
  key: 'toll',
  title: 'The Toll',
  text: 'Somebody wants gold.',
  zone: { id: 'woods', name: 'Woods' },
  options: [{ key: 'pay', label: 'Pay', outcomes: [{ chance: 100 }] }, { key: 'go', label: 'Go', outcomes: [{ chance: 100 }] }],
};
const result: RoadSceneResult = {
  text: 'You may pass.', gold: 0, turnsWon: 0, health: 0, cache: null, camp: null, effect: null,
  turns: { currentTurns: 77, timeToCapMs: null, lastRegenAt: '' }, tax: null, stateUpdates: { gold: 40 },
};
const switchedOn = { ...ORIGINAL_GAME_NUMBERS, 'EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN': 0.0005 };

function buildHook(activeZoneId: string | null = 'woods') {
  const params = {
    activeZoneIdRef: { current: activeZoneId },
    runAction: async (_name: string, fn: () => Promise<void>) => { await fn(); },
    pushLog: vi.fn(),
    setTurns: vi.fn(),
    setActionError: vi.fn(),
    stateSetters: { setGold: vi.fn() } as never,
    updateQuestProgress: vi.fn(),
    refreshPendingEncounters: vi.fn().mockResolvedValue(undefined),
    reloadZones: vi.fn().mockResolvedValue(undefined),
    activatePendingLoot: vi.fn().mockResolvedValue(undefined),
    loadAll: vi.fn().mockResolvedValue(undefined),
  };
  const hook = renderHook((props: { playerId: string; activeZoneId: string | null }) => useRoadScene({ ...params, ...props }), {
    initialProps: { playerId: 'hero', activeZoneId },
  });
  const arrive = (zoneId: string, newScene?: RoadSceneData) => {
    params.activeZoneIdRef.current = zoneId;
    act(() => hook.result.current.meetRoadScene(newScene));
    hook.rerender({ playerId: 'hero', activeZoneId: zoneId });
  };
  return { ...hook, params, arrive };
}

describe('useRoadScene', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    numbersMock.mockReturnValue(switchedOn);
    apiMock.getWaitingRoadScene.mockResolvedValue({ data: { scene: null } });
  });

  it('asks for a waiting scene only where there are scenes, and again for another character', async () => {
    numbersMock.mockReturnValue(ORIGINAL_GAME_NUMBERS);
    const off = buildHook();
    expect(apiMock.getWaitingRoadScene).not.toHaveBeenCalled();
    off.unmount();

    numbersMock.mockReturnValue(switchedOn);
    apiMock.getWaitingRoadScene.mockResolvedValueOnce({ data: { scene } });
    const hook = buildHook();
    await waitFor(() => expect(hook.result.current.roadScene).toEqual(scene));
    expect(hook.result.current.isRoadSceneOpen).toBe(false);

    hook.rerender({ playerId: 'other', activeZoneId: 'woods' });
    await waitFor(() => expect(hook.result.current.roadScene).toBeNull());
    expect(apiMock.getWaitingRoadScene).toHaveBeenCalledTimes(2);
  });

  it('keeps the waiting scene also if it asks before the zones are there', async () => {
    apiMock.getWaitingRoadScene.mockResolvedValue({ data: { scene } });
    const hook = buildHook(null);
    hook.arrive('woods');
    await waitFor(() => expect(hook.result.current.roadScene).toEqual(scene));
    expect(apiMock.getWaitingRoadScene).toHaveBeenCalledTimes(1);
  });

  it('ignores an answer that comes after the player has left the zone', async () => {
    let answer = (_: { data: { scene: RoadSceneData } }) => {};
    apiMock.getWaitingRoadScene.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const hook = buildHook();
    const next = { ...scene, key: 'bridge' };
    hook.arrive('town', next);
    await act(async () => answer({ data: { scene } }));
    expect(hook.result.current.roadScene).toEqual(next);
  });

  it('loses the scene when the player leaves the zone, even if they come back', async () => {
    const hook = buildHook();
    act(() => hook.result.current.meetRoadScene(scene));
    hook.arrive('woods');
    expect(hook.result.current.roadScene).toEqual(scene);

    hook.arrive('town');
    expect(hook.result.current.roadScene).toBeNull();
    hook.arrive('woods');
    expect(hook.result.current.roadScene).toBeNull();
  });

  it('opens the scene of a journey where the player arrives', async () => {
    const hook = buildHook();
    act(() => hook.result.current.meetRoadScene(scene));
    const next = { ...scene, key: 'bridge' };
    hook.arrive('town', next);
    expect(hook.result.current).toMatchObject({ roadScene: next, isRoadSceneOpen: true });
  });

  it('opens with a new scene, and keeps it if the player decides later', async () => {
    const hook = buildHook();
    act(() => hook.result.current.meetRoadScene(undefined));
    expect(hook.result.current.isRoadSceneOpen).toBe(false);

    act(() => hook.result.current.meetRoadScene(scene));
    expect(hook.result.current).toMatchObject({ roadScene: scene, isRoadSceneOpen: true });

    await act(() => hook.result.current.closeRoadScene());
    expect(hook.result.current).toMatchObject({ roadScene: scene, isRoadSceneOpen: false });
  });

  it('shows the end first, and then applies what the choice changed', async () => {
    apiMock.chooseInRoadScene.mockResolvedValue({
      data: { ...result, camp: { totalMobs: 3 }, effect: { title: 'Songs' }, pendingLootSessionId: 'loot' },
    });
    const { result: hook, params } = buildHook();
    act(() => hook.current.meetRoadScene(scene));
    await act(() => hook.current.chooseInScene(scene.options[0]!));

    expect(apiMock.chooseInRoadScene).toHaveBeenCalledWith('toll', 'pay');
    expect(hook.current.roadSceneEnd).toMatchObject({ option: { key: 'pay' }, result: { text: 'You may pass.' } });
    expect(params.setTurns).toHaveBeenCalledWith(77);
    expect(params.pushLog).toHaveBeenCalledWith(expect.objectContaining({ message: 'The Toll: You may pass.' }));
    expect(params.activatePendingLoot).not.toHaveBeenCalled();

    await act(() => hook.current.closeRoadScene());
    expect(hook.current).toMatchObject({ roadScene: null, roadSceneEnd: null, isRoadSceneOpen: false });
    expect((params.stateSetters as { setGold: unknown }).setGold).toHaveBeenCalledWith(40);
    expect(params.refreshPendingEncounters).toHaveBeenCalledTimes(1);
    expect(params.reloadZones).toHaveBeenCalledTimes(1);
    expect(params.activatePendingLoot).toHaveBeenCalledWith('loot');
  });

  it('keeps the scene open after a refusal', async () => {
    apiMock.chooseInRoadScene.mockResolvedValue({ error: { code: 'INSUFFICIENT_GOLD', message: 'Not enough gold' } });
    const { result: hook } = buildHook();
    act(() => hook.current.meetRoadScene(scene));
    await act(() => hook.current.chooseInScene(scene.options[0]!));
    expect(hook.current).toMatchObject({ roadScene: scene, isRoadSceneOpen: true, roadSceneError: 'Not enough gold', roadSceneEnd: null });
  });

  it('closes and loads everything again if the scene is over already', async () => {
    apiMock.chooseInRoadScene.mockResolvedValue({ error: { code: 'SCENE_IS_OVER', message: 'It is over' } });
    const { result: hook, params } = buildHook();
    act(() => hook.current.meetRoadScene(scene));
    await act(() => hook.current.chooseInScene(scene.options[0]!));
    expect(hook.current).toMatchObject({ roadScene: null, isRoadSceneOpen: false });
    expect(params.loadAll).toHaveBeenCalledTimes(1);
    expect(params.setActionError).toHaveBeenCalledWith('It is over');
  });
});
