import { useState } from 'react';

const STORAGE_KEY = 'recentMoves';
const PLACES = 3;

function readRecentMoves(): string[] {
  if (typeof window === 'undefined') return [];
  return localStorage.getItem(STORAGE_KEY)?.split(',') ?? [];
}

/**
 * The combat moves that the player has last picked by hand, on this device.
 * One that is among them already keeps its place, so that no button jumps.
 */
export function useRecentMoves(): [string[], (actionId: string) => void] {
  const [recent, setRecent] = useState(readRecentMoves);

  const remember = (actionId: string) => {
    if (recent.includes(actionId)) return;
    const next = [actionId, ...recent].slice(0, PLACES);
    localStorage.setItem(STORAGE_KEY, next.join(','));
    setRecent(next);
  };

  return [recent, remember];
}
