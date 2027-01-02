import type { RoadSceneOption, RoadSceneResult } from '@pocketrealm/shared';
import { expect, it } from 'vitest';
import { wait } from './acts';
import type { Kind } from './roadScenes.types';
import { endOf } from './signs';

/** An option with these ends. Each lasts as long as its place in the list. */
function endWith(kinds: readonly Kind[], result: Partial<RoadSceneResult>, outcomes: RoadSceneOption['outcomes'] = []): Kind | undefined {
  const ends = Object.fromEntries(kinds.map((kind, index) => [kind, wait(index)]));
  const nothing = { text: '', gold: 0, turnsWon: 0, health: 0, cache: null, camp: null, effect: null };
  const act = endOf(
    { cast: {}, opening: wait(0), ends: { try: ends } },
    { key: 'try', label: 'Try', outcomes },
    { ...nothing, ...result } as RoadSceneResult,
  );
  return act && kinds[act.lasts];
}

it('tells the ends of an option apart by the result, whatever order they are written in', () => {
  const effect = { title: 'Curse' } as unknown as RoadSceneResult['effect'];
  expect(endWith(['effect', 'hurt'], { health: -5, effect })).toBe('hurt');
  expect(endWith(['effect', 'hurt'], { effect })).toBe('effect');
  expect(endWith(['nothing', 'gold'], { gold: 5 })).toBe('gold');
  expect(endWith(['nothing', 'gold'], {})).toBe('nothing');
});

it('knows the end of a health potion for somebody healthy, and of a blow for somebody who is nearly dead', () => {
  expect(endWith(['hurt', 'healed'], {}, [{ chance: 60, health: 1 }, { chance: 40, health: -0.3 }])).toBe('healed');
  expect(endWith(['gold', 'hurt'], {}, [{ chance: 50, gold: 5 }, { chance: 50, health: -0.3 }])).toBe('hurt');
});

it('has no end for a result that nobody has thought of', () => {
  expect(endWith(['gold', 'healed'], { turnsWon: 5 }, [{ chance: 100, gold: 5 }])).toBeUndefined();
});
