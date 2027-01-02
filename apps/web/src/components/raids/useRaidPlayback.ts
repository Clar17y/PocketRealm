import { useCallback, useState } from 'react';
import type { CompanionRaidData, CompanionRaidFight } from '@pocketrealm/shared';
import { RAID_ROUND_MS } from '@/components/combat/beatTiming';
import { useRoundPlayback } from '@/hooks/useRoundPlayback';
import { paceOf, replayFight } from './raidReplay';

/** So long the player still sees how a room ended, before the next one takes its place. */
const LAST_LOOK_MS = 500;

/** Plays the fights in a raid on the stage, round by round. */
export function useRaidPlayback() {
  /** The raid after every round since the page opened. */
  const [moments, setMoments] = useState<CompanionRaidData[]>([]);
  const [{ isDecided, pace, lastRound }, setFight] = useState({ isDecided: false, pace: 1, lastRound: 0 });

  const roundMs = RAID_ROUND_MS * pace;
  const { shown, isPlaying, skip } = useRoundPlayback(moments.length, roundMs, roundMs + (isDecided ? LAST_LOOK_MS : 0));

  const play = (before: CompanionRaidData, fight: CompanionRaidFight) => {
    const next = replayFight(before, fight);
    setMoments((known) => [...known, ...next]);
    setFight({
      isDecided: fight.outcome !== 'undecided',
      pace: paceOf(next.length),
      lastRound: before.roundNumber + next.length,
    });
  };
  const reset = useCallback(() => setMoments([]), []);

  return {
    /**
     * What the stage shows instead of the raid itself. After a single round that is the same raid, but with the
     * monsters that fell in it. After a decided fight, the raid has already moved on.
     */
    moment: isPlaying || !isDecided ? moments.at(shown - 1) : undefined,
    isPlaying,
    /** The fight that is shown, or was shown last, has decided the room. */
    isDecided,
    pace,
    lastRound,
    play,
    skip,
    /** For a raid that the server has sent anew. */
    reset,
  };
}

export type RaidPlayback = ReturnType<typeof useRaidPlayback>;
