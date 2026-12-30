'use client';

import { useSyncExternalStore } from 'react';
import { ORIGINAL_GAME_NUMBERS, readGameNumbers, type GameNumbers } from '@pocketrealm/shared';
import { getGameNumbers } from '@/lib/api';

const MAX_AGE_MS = 60_000;

let latest = ORIGINAL_GAME_NUMBERS;
let requestedAt = Number.NEGATIVE_INFINITY;
const listeners = new Set<() => void>();

async function refresh(): Promise<void> {
  if (Date.now() - requestedAt < MAX_AGE_MS) return;
  requestedAt = Date.now();

  const { data } = await getGameNumbers();
  if (!data) {
    requestedAt = Number.NEGATIVE_INFINITY;
    return;
  }
  latest = readGameNumbers(data.numbers);
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  void refresh();
  return () => listeners.delete(notify);
}

/** The numbers that the server uses now, at most a minute old when the page opens. Until it answers, the original ones. */
export function useGameNumbers(): GameNumbers {
  return useSyncExternalStore(subscribe, () => latest, () => ORIGINAL_GAME_NUMBERS);
}
