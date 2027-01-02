'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  DungeonBonusId,
  DungeonOverview,
  DungeonPayout,
  DungeonRunView,
  EncounterMobSnapshot,
  EncounterRoundSnapshot,
  MobTelegraphEntry,
} from '@pocketrealm/shared';
import { useHasLeft } from '@/hooks/useHasLeft';
import type { ApiResponse } from '@/lib/api/core';
import * as api from '@/lib/api/dungeon';

/** A floor as the stage shows it */
export interface StagedFloor {
  floor: number;
  mobFamilyName: string;
  mobs: EncounterMobSnapshot[];
  /** The player before the first round */
  player: DungeonRunView['player'];
  /** Attacks announced for the first round. Later ones are in the log of the round before. */
  telegraphs: MobTelegraphEntry[];
  rounds: EncounterRoundSnapshot[];
  /** Set once the fight is over. The floor stays on the stage until the player goes on. */
  result: api.DungeonFightResponse | null;
}

/** A run that is over */
export interface EndedRun {
  how: 'left' | 'fled' | 'defeated';
  /** Floors cleared */
  depth: number;
  payout: DungeonPayout;
}

export interface UseDungeonOptions {
  /** Takes over what a request has changed outside the dungeon. */
  onSideEffects: (effects: api.DungeonSideEffects) => void;
  /** Lets the player choose what to keep of loot that has no room in the backpack. */
  onPendingLoot: (sessionId: string) => void;
  setError: (message: string | null) => void;
}

function stageOf({ nextFloor, player, fight }: DungeonRunView): StagedFloor {
  return { ...nextFloor, player, telegraphs: fight?.telegraphs ?? [], rounds: fight?.rounds ?? [], result: null };
}

/** The dungeon of this week, the player's run in it, and everything that they can do there. */
export function useDungeon({ onSideEffects, onPendingLoot, setError }: UseDungeonOptions) {
  const [overview, setOverview] = useState<DungeonOverview | null>(null);
  /** This server does not know the dungeon yet. */
  const [isClosed, setIsClosed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [foughtFloor, setFoughtFloor] = useState<StagedFloor | null>(null);
  const [endedRun, setEndedRun] = useState<EndedRun | null>(null);
  const hasLeft = useHasLeft();
  const run = overview?.run ?? null;

  const load = useCallback(async () => {
    const { data, error } = await api.getDungeon();
    if (data) setOverview(data);
    else if (error?.code === 'NOT_FOUND') setIsClosed(true);
    else setError(error?.message ?? 'Failed to load the dungeon');
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  const setRun = (next: DungeonRunView | null) => setOverview((current) => current && { ...current, run: next });

  async function request<T extends api.DungeonSideEffects>(send: () => Promise<ApiResponse<T>>): Promise<T | null> {
    setIsBusy(true);
    setError(null);
    const { data, error } = await send();
    if (data) {
      onSideEffects(data);
    } else {
      // The run may have moved on in another window.
      setFoughtFloor(null);
      await load();
      setError(error?.message ?? 'Something went wrong in the dungeon');
    }
    setIsBusy(false);
    return data ?? null;
  }

  async function changeRun(send: () => Promise<ApiResponse<api.DungeonRunResponse>>) {
    const answer = await request(send);
    if (!answer) return;
    setFoughtFloor(null);
    setRun(answer.run);
  }

  async function fight(send: () => Promise<ApiResponse<api.DungeonFightResponse>>) {
    const result = await request(send);
    if (!result || !run) return;
    setRun(result.run);
    if (result.outcome === 'ongoing') return;
    const stage = stageOf(run);
    const { telegraphs = [], rounds } = result;
    setFoughtFloor({ ...stage, telegraphs, rounds: [...stage.rounds, ...rounds], result });
    if (!result.payout) return;
    setEndedRun({ how: 'defeated', depth: run.depth, payout: result.payout });
    const { pendingLootSessionId } = result.payout;
    if (hasLeft.current && pendingLootSessionId) onPendingLoot(pendingLootSessionId);
  }

  async function leave() {
    const answer = await request(api.leaveDungeon);
    if (!answer || !run) return;
    const { payout } = answer;
    setFoughtFloor(null);
    setRun(null);
    setEndedRun({ how: run.state === 'fighting' ? 'fled' : 'left', depth: run.depth, payout });
    if (payout.pendingLootSessionId) onPendingLoot(payout.pendingLootSessionId);
  }

  /** Back to the entrance, where the ranking has changed. */
  async function closeRun() {
    setIsBusy(true);
    await load();
    setFoughtFloor(null);
    setEndedRun(null);
    setIsBusy(false);
  }

  return {
    overview,
    isClosed,
    isBusy,
    run,
    endedRun,
    /** Nothing, if the player comes back while they have to choose a bonus */
    stage: foughtFloor ?? (run && run.state !== 'choosing' ? stageOf(run) : null),
    reload: load,
    enter: () => changeRun(api.enterDungeon),
    startFight: () => changeRun(api.startDungeonFight),
    playRound: (move: { action?: string; targetMobSlot?: number }) => fight(() => api.playDungeonRound(move)),
    finishFight: () => fight(api.finishDungeonFight),
    takeBonus: (bonusId: DungeonBonusId) => changeRun(() => api.takeDungeonBonus(bonusId)),
    leave,
    closeRun,
  };
}

export type DungeonControls = ReturnType<typeof useDungeon>;
