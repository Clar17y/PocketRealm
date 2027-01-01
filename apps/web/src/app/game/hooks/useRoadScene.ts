import { useCallback, useEffect, useState } from 'react';
import type { QuestProgressUpdate, RoadSceneData, RoadSceneOption, RoadSceneResult } from '@pocketrealm/shared';
import { chooseInRoadScene, getWaitingRoadScene } from '@/lib/api';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import { applyStateUpdates, type StateSetters } from '../applyStateUpdates';
import type { ActivityLogEntry } from '../gameController.types';
import { nowStamp } from './useActivityLog';

interface UseRoadSceneParams {
  playerId: string | undefined;
  runAction: (name: string, fn: () => Promise<void>) => Promise<void>;
  pushLog: (...entries: ActivityLogEntry[]) => void;
  setTurns: (n: number) => void;
  setActionError: (msg: string) => void;
  stateSetters: StateSetters;
  updateQuestProgress: (updates?: QuestProgressUpdate[]) => void;
  refreshPendingEncounters: () => Promise<unknown>;
  reloadZones: () => Promise<void>;
  activatePendingLoot: (sessionId: string) => Promise<void>;
  loadAll: () => Promise<void>;
}

/** The road scene that waits for the player's decision, and its end. Only one waits at a time, until the player decides. */
export function useRoadScene({
  playerId,
  runAction,
  pushLog,
  setTurns,
  setActionError,
  stateSetters,
  updateQuestProgress,
  refreshPendingEncounters,
  reloadZones,
  activatePendingLoot,
  loadAll,
}: UseRoadSceneParams) {
  const [roadScene, setRoadScene] = useState<RoadSceneData | null>(null);
  const [isRoadSceneOpen, setIsRoadSceneOpen] = useState(false);
  const [roadSceneEnd, setRoadSceneEnd] = useState<{ option: RoadSceneOption; result: RoadSceneResult } | null>(null);
  const [roadSceneError, setRoadSceneError] = useState<string | null>(null);

  const numbers = useGameNumbers();
  // A server that doesn't know road scenes doesn't name these numbers either.
  const hasRoadScenes = numbers['EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN'] > 0
    || numbers['EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN'] > 0;

  const openRoadScene = useCallback(() => {
    setRoadSceneError(null);
    setIsRoadSceneOpen(true);
  }, []);

  useEffect(() => {
    setRoadScene(null);
    setIsRoadSceneOpen(false);
    if (!playerId || !hasRoadScenes) return;

    let isCurrent = true;
    void getWaitingRoadScene().then(({ data }) => {
      if (isCurrent && data?.scene) setRoadScene(data.scene);
    });
    return () => { isCurrent = false; };
  }, [playerId, hasRoadScenes]);

  const meetRoadScene = useCallback((scene: RoadSceneData | null | undefined) => {
    if (!scene) return;
    setRoadScene(scene);
    openRoadScene();
  }, [openRoadScene]);

  const chooseInScene = (option: RoadSceneOption) => runAction('roadScene', async () => {
    if (!roadScene) return;
    setRoadSceneError(null);

    const { data, error } = await chooseInRoadScene(roadScene.key, option.key);
    if (error?.code === 'SCENE_IS_OVER') {
      // The player has decided elsewhere, or the answer got lost on the way.
      setRoadScene(null);
      setIsRoadSceneOpen(false);
      await loadAll();
      setActionError(error.message);
      return;
    }
    if (!data) {
      setRoadSceneError(error?.message ?? 'That did not work. Try again.');
      return;
    }

    setTurns(data.turns.currentTurns);
    updateQuestProgress(data.questProgress);
    pushLog({ timestamp: nowStamp(), type: 'info', message: `${roadScene.title}: ${data.text}` });
    setRoadSceneEnd({ option, result: data });
  });

  /** Before the decision this puts it off, and the scene keeps waiting. */
  const closeRoadScene = async () => {
    setIsRoadSceneOpen(false);
    if (!roadSceneEnd) return;

    const { camp, effect, pendingLootSessionId, stateUpdates } = roadSceneEnd.result;
    setRoadScene(null);
    setRoadSceneEnd(null);
    applyStateUpdates(stateUpdates, stateSetters);
    if (camp) await refreshPendingEncounters();
    if (effect) await reloadZones().catch(() => undefined);
    if (pendingLootSessionId) await activatePendingLoot(pendingLootSessionId);
  };

  return {
    roadScene,
    roadSceneEnd,
    roadSceneError,
    isRoadSceneOpen,
    openRoadScene,
    meetRoadScene,
    chooseInScene,
    closeRoadScene,
  };
}
