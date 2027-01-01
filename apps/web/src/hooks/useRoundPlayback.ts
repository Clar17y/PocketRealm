import { useEffect, useState } from 'react';

/** Shows the rounds of a fight one after the other as they come in. Those that are there at the beginning have been played. */
export function useRoundPlayback(total: number, roundMs: number) {
  const [played, setPlayed] = useState(total);

  useEffect(() => {
    if (played >= total) return;
    const timer = setTimeout(() => setPlayed(played + 1), roundMs);
    return () => clearTimeout(timer);
  }, [played, total, roundMs]);

  return {
    /** How many rounds to show. The last one is still moving while `isPlaying`. */
    shown: Math.min(played + 1, total),
    isPlaying: played < total,
    skip: () => setPlayed(total),
  };
}
