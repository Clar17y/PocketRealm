import type { RoadSceneEffect, RoadSceneOutcome, RoadSceneResult } from '@pocketrealm/shared';
import { expect, it } from 'vitest';
import { wait } from './acts';
import type { Kind } from './roadScenes.types';
import { endOf } from './signs';

const CURSE: RoadSceneEffect = { title: 'Curse', type: 'damage_up', value: 0.2, hours: 24 };
const LUCK: RoadSceneEffect = { title: 'Luck', type: 'damage_down', value: 0.2, hours: 24 };

/** The end that is played for such a result, if the option has these outcomes and an end of each of these kinds. */
function endWith(kinds: readonly Kind[], outcomes: Omit<RoadSceneOutcome, 'chance'>[], result: Partial<RoadSceneResult>): Kind | undefined {
  const nothing: RoadSceneResult = {
    text: '', gold: 0, turnsWon: 0, health: 0, cache: null, camp: null, effect: null,
    turns: { currentTurns: 500, timeToCapMs: 1000, lastRegenAt: '' }, tax: null, stateUpdates: {},
  };
  // Each lasts as long as its place in the list.
  const ends = Object.fromEntries(kinds.map((kind, index) => [kind, wait(index)]));
  const act = endOf(
    { cast: {}, opening: wait(0), ends: { try: ends } },
    { key: 'try', label: 'Try', outcomes: outcomes.map((outcome) => ({ chance: 50, ...outcome })) },
    { ...nothing, ...result },
  );
  return act && kinds[act.lasts];
}

const withHealth = (currentHp: number) => ({ stateUpdates: { hp: { currentHp, maxHp: 100 } } }) as Partial<RoadSceneResult>;
const withEffect = ({ title }: RoadSceneEffect) => ({ effect: { title } }) as Partial<RoadSceneResult>;

it('tells the ends of an option apart by the result, whatever order they are written in', () => {
  const outcomes = [{ gold: 5 }, { health: -0.3, effect: CURSE }, {}];
  const kinds: Kind[] = ['nothing', 'effect', 'hurt', 'gold'];
  expect(endWith(kinds, outcomes, { gold: 5 })).toBe('gold');
  expect(endWith(kinds, outcomes, { health: -30, ...withEffect(CURSE) })).toBe('hurt');
  expect(endWith(kinds, outcomes, {})).toBe('nothing');
});

it('plays the same end when the bank is too full for the turns', () => {
  const outcomes = [{ turns: 200 }, { health: -0.4, effect: CURSE }];
  const isFull = { turns: { currentTurns: 1000, timeToCapMs: null, lastRegenAt: '' } };
  expect(endWith(['turns', 'hurt'], outcomes, { turnsWon: 0, ...isFull })).toBe('turns');
  expect(endWith(['turns', 'hurt'], outcomes, { turnsWon: 70, ...isFull })).toBe('turns');
  expect(endWith(['turns', 'hurt'], outcomes, { health: -40, ...withEffect(CURSE), ...isFull })).toBe('hurt');
});

it('plays the same end when there is no health to win or to lose', () => {
  const potion = [{ health: 1 }, { health: -0.3 }];
  expect(endWith(['hurt', 'healed'], potion, withHealth(100))).toBe('healed');
  expect(endWith(['hurt', 'healed'], potion, withHealth(1))).toBe('hurt');
  expect(endWith(['turns', 'hurt'], [{ turns: 300 }, { health: -0.4 }], withHealth(1))).toBe('hurt');
  const joke = [{ effect: LUCK }, { health: -0.6, effect: CURSE }];
  expect(endWith(['effect', 'hurt'], joke, { ...withEffect(CURSE), ...withHealth(1) })).toBe('hurt');
});

it('has no end for a result that nobody has thought of', () => {
  expect(endWith(['gold', 'healed'], [{ gold: 5 }], { turnsWon: 5 })).toBeUndefined();
});
