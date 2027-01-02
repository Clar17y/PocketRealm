import { useEffect, useState } from 'react';

/**
 * Shows the rounds of a fight one after the other as they come in. Those that are there at the beginning have been
 * played. The last one can stay longer, when something else takes its place.
 */
export function useRoundPlayback(total: number, roundMs: number, lastRoundMs = roundMs) {
  const [played, setPlayed] = useState(total);
  // Fewer than before: another fight.
  if (played > total) setPlayed(total);

  const isLast = played === total - 1;
  const shownMs = isLast ? lastRoundMs : roundMs;
  useEffect(() => {
    if (played >= total) return;
    const timer = setTimeout(() => setPlayed(played + 1), shownMs);
    return () => clearTimeout(timer);
  }, [played, total, shownMs]);

  return {
    /** How many rounds to show. The last one is still moving while `isPlaying`. */
    shown: Math.min(played + 1, total),
    isPlaying: played < total,
    skip: () => setPlayed(total),
  };
}
