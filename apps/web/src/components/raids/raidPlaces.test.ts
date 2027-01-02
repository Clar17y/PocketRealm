import { describe, expect, it } from 'vitest';
import { enemyPlaces, takePlaces } from './raidPlaces';

describe('takePlaces', () => {
  it('lets everybody keep their place, and gives somebody new the first one that is free', () => {
    const called = takePlaces(takePlaces(new Map(), ['boss']), ['boss', 'a', 'b']);
    expect(Object.fromEntries(called)).toEqual({ boss: 0, a: 1, b: 2 });

    // The first helper is dead, and the boss calls two more.
    expect(Object.fromEntries(takePlaces(called, ['boss', 'b', 'c', 'd']))).toEqual({ boss: 0, b: 2, c: 1, d: 3 });
  });
});

describe('enemyPlaces', () => {
  it('has a place for each enemy of a room, and one more for everybody that a boss can call', () => {
    expect([1, 2, 3, 4].map((count) => enemyPlaces(false, count).length)).toEqual([1, 2, 3, 4]);
    expect(enemyPlaces(true, 1).length).toBeGreaterThan(4);
  });
});
