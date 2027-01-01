import { describe, expect, it } from 'vitest';
import { findPossibleRoadScenes, type MetRoadScene, type RoadSceneConditions } from './roadScenes';

function scene(key: string, conditions: Partial<RoadSceneConditions> = {}): RoadSceneConditions {
  return { key, place: null, zones: [], after: null, ...conditions };
}

function met(sceneKey: string, details: Partial<MetRoadScene> = {}): MetRoadScene {
  const at = new Date('2027-01-01T10:00:00Z');
  return { sceneKey, times: 1, metAt: at, choice: 'leave', chosenAt: at, ...details };
}

const here = { place: 'explore', zoneName: 'Deep Forest' } as const;

function keys(scenes: RoadSceneConditions[], known: MetRoadScene[] = [], at: Parameters<typeof findPossibleRoadScenes>[2] = here) {
  return findPossibleRoadScenes(scenes, known, at).map(({ key }) => key);
}

describe('findPossibleRoadScenes', () => {
  it('finds nothing without scenes', () => {
    expect(keys([])).toEqual([]);
  });

  it('keeps to the place and the zone', () => {
    const scenes = [
      scene('anywhere'),
      scene('on_the_road', { place: 'travel' }),
      scene('exploring', { place: 'explore' }),
      scene('other_zone', { zones: ['Cave Entrance'] }),
      scene('this_zone', { zones: ['Cave Entrance', 'Deep Forest'] }),
    ];
    expect(keys(scenes)).toEqual(['anywhere', 'exploring', 'this_zone']);
    expect(keys(scenes, [], { ...here, place: 'travel' })).toEqual(['anywhere', 'on_the_road', 'this_zone']);
  });

  it('shows new scenes first, then those that the player has met least often', () => {
    const scenes = [scene('a'), scene('b'), scene('c')];
    expect(keys(scenes, [met('a')])).toEqual(['b', 'c']);
    expect(keys(scenes, [met('a', { times: 2 }), met('b'), met('c')])).toEqual(['b', 'c']);
    expect(keys(scenes, [met('a'), met('b'), met('c')])).toEqual(['a', 'b', 'c']);
  });

  describe('with a scene that follows from a decision', () => {
    const scenes = [scene('bandit'), scene('new'), scene('revenge', { after: { scene: 'bandit', option: 'rob' } })];

    it('leaves it out before the decision and after another one', () => {
      expect(keys(scenes)).toEqual(['bandit', 'new']);
      expect(keys(scenes, [met('bandit', { choice: null, chosenAt: null })])).toEqual(['new']);
      expect(keys(scenes, [met('bandit', { choice: 'help' })])).toEqual(['new']);
    });

    it('shows it before all others after the decision', () => {
      expect(keys(scenes, [met('bandit', { choice: 'rob' })])).toEqual(['revenge']);
    });

    it('still keeps to its conditions', () => {
      const elsewhere = [scene('new'), scene('revenge', { after: { scene: 'bandit', option: 'rob' }, zones: ['Whispering Plains'] })];
      expect(keys(elsewhere, [met('bandit', { choice: 'rob' })])).toEqual(['new']);
    });

    it('shows it once for each decision', () => {
      const decision = new Date('2027-01-01T10:00:00Z');
      const later = new Date('2027-01-01T11:00:00Z');
      const robbed = met('bandit', { choice: 'rob', chosenAt: decision });
      expect(keys(scenes, [robbed, met('revenge', { metAt: later })])).toEqual(['new']);
      expect(keys(scenes, [{ ...robbed, times: 2, chosenAt: later }, met('revenge', { metAt: decision })])).toEqual(['revenge']);
    });
  });
});
