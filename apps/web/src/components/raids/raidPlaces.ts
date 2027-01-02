import { useState } from 'react';

/** The scene, in art pixels. On a wide screen both sides come together in the middle. */
export const SCENE = { width: 300, height: 207 };

/** Where somebody stands, in art pixels: how far from the edge of their side, and how low their feet are. */
export interface Place {
  inset: number;
  feet: number;
}

/** In the order in which the party takes them: who is hit most stands in front. */
export const PARTY_PLACES: readonly Place[] = [
  { inset: 36, feet: 146 },
  { inset: 36, feet: 200 },
  { inset: 36, feet: 92 },
  { inset: -10, feet: 173 },
  { inset: -10, feet: 119 },
];

/** By how many enemies a room begins with. */
const ENEMY_PLACES: readonly (readonly Place[])[] = [
  [{ inset: 40, feet: 160 }],
  [{ inset: 70, feet: 120 }, { inset: 14, feet: 180 }],
  [{ inset: 70, feet: 152 }, { inset: 2, feet: 108 }, { inset: 2, feet: 197 }],
  [{ inset: 70, feet: 110 }, { inset: 2, feet: 94 }, { inset: 70, feet: 202 }, { inset: 2, feet: 186 }],
];

/** The boss, and at its feet those that it calls. */
const BOSS_PLACES: readonly Place[] = [
  { inset: 2, feet: 168 },
  { inset: 46, feet: 204 },
  { inset: 2, feet: 204 },
  { inset: 90, feet: 204 },
  { inset: 68, feet: 188 },
  { inset: 24, feet: 188 },
];

export function enemyPlaces(isBossRoom: boolean, count: number): readonly Place[] {
  return isBossRoom ? BOSS_PLACES : ENEMY_PLACES[Math.min(count, ENEMY_PLACES.length) - 1] ?? [];
}

/** Everybody keeps the number of their place. Somebody new takes the first one that is free. */
export function takePlaces(places: ReadonlyMap<string, number>, ids: readonly string[]): ReadonlyMap<string, number> {
  const taken = new Map([...places].filter(([id]) => ids.includes(id)));
  for (const id of ids) {
    if (taken.has(id)) continue;
    const numbers = new Set(taken.values());
    let free = 0;
    while (numbers.has(free)) free++;
    taken.set(id, free);
  }
  return taken;
}

export function usePlaces(ids: readonly string[]): ReadonlyMap<string, number> {
  const [places, setPlaces] = useState<ReadonlyMap<string, number>>(() => takePlaces(new Map(), ids));
  const next = takePlaces(places, ids);
  if ([...next].join() !== [...places].join()) setPlaces(next);
  return next;
}
