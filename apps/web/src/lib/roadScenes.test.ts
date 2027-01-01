import { describe, expect, it } from 'vitest';
import type { RoadSceneEffect, RoadSceneOption, RoadSceneResult } from '@pocketrealm/shared';
import { describeCost, describeEffect, describeOutcome, describeResult, missingForOption } from './roadScenes';

const effect: RoadSceneEffect = { title: 'Bad Blood', type: 'damage_up', value: 0.25, family: 'Bandits', hours: 24 };
const option: RoadSceneOption = {
  key: 'rob',
  label: 'Rob them',
  cost: { gold: 60, turns: 90 },
  needs: { skill: 'melee', level: 7 },
  outcomes: [{ chance: 70, gold: 1200, effect }, { chance: 30, health: -0.4 }],
};
const wallet = { gold: 60, turns: 100, skills: [{ skillType: 'melee', level: 7 }], guildTaxRate: 10 };

describe('describeEffect', () => {
  it.each([
    [effect, 'Bandits deal 25% more damage in Woods for 24 hours, only for you'],
    [{ ...effect, family: undefined, type: 'spawn_rate_down' as const, hours: 12 }, '25% fewer monsters in Woods for 12 hours, only for you'],
    [{ ...effect, family: undefined, type: 'yield_up' as const, resource: 'iron_ore' }, '25% more Iron Ore when gathering in Woods for 24 hours, only for you'],
    [{ ...effect, family: undefined, type: 'yield_up' as const }, '25% more from gathering in Woods for 24 hours, only for you'],
  ])('says what changes, where, how long and for whom', (given, expected) => {
    expect(describeEffect(given, 'Woods')).toBe(expected);
  });
});

it('describes everything that an outcome brings', () => {
  expect(describeOutcome({ chance: 100, gold: 1200, turns: 330, health: 0.5, cache: true, camp: 'Goblins' }, 'Woods'))
    .toEqual(['+1,200 gold', '+330 turns','50% of your health back', 'the loot of a hidden cache', 'you find a camp of Goblins']);
  expect(describeOutcome({ chance: 100, health: -0.4 }, 'Woods')).toEqual(['you lose 40% of your health']);
  expect(describeOutcome({ chance: 100, health: 1 }, 'Woods')).toEqual(['all of your health back']);
  expect(describeOutcome({ chance: 100 }, 'Woods')).toEqual([]);
});

it('names the price with the guild tax', () => {
  expect(describeCost(option, 0)).toBe('90 turns and 60 gold');
  expect(describeCost(option, 10)).toBe('100 turns and 60 gold');
  expect(describeCost({ ...option, cost: undefined }, 10)).toBeNull();
});

it('says what the player lacks for an option', () => {
  expect(missingForOption(option, wallet)).toBeNull();
  expect(missingForOption(option, { ...wallet, turns: 99 })).toBe('not enough turns');
  expect(missingForOption(option, { ...wallet, gold: 59 })).toBe('not enough gold');
  expect(missingForOption(option, { ...wallet, skills: [{ skillType: 'melee', level: 6 }] })).toBe('your level is 6');
  expect(missingForOption(option, { ...wallet, skills: [] })).toBe('your level is 1');
});

describe('describeResult', () => {
  const nothing: RoadSceneResult = {
    text: 'Done.', gold: 0, turnsWon: 0, health: 0, cache: null, camp: null, effect: null,
    turns: { currentTurns: 1, timeToCapMs: null, lastRegenAt: '' }, tax: null, stateUpdates: {},
  };

  it('lists everything that the choice brought', () => {
    expect(describeResult({
      ...nothing, gold: 1200, turnsWon: 45, health: -30,
      cache: {
        materials: [{ itemTemplateId: 'r', name: 'Rough Ruby', quantity: 2 }],
        soulboundItem: { itemTemplateId: 'f', name: 'Wolf Fang', rarity: 'rare' },
      },
      camp: { encounterSiteId: 'c', mobFamilyId: 'b', siteName: 'Small Bandit Camp', size: 'small', totalMobs: 3 },
      effect: { title: 'Bad Blood' } as RoadSceneResult['effect'],
    }, option, 'Woods')).toEqual([
      '+1,200 gold', '+45 turns', '-30 health', '2x Rough Ruby', 'Rare Wolf Fang',
      'Small Bandit Camp found, 3 monsters. You can attack it from the Combat screen',
      'Bandits deal 25% more damage in Woods for 24 hours, only for you',
    ]);
  });

  it('is empty if nothing changed', () => {
    expect(describeResult(nothing, option, 'Woods')).toEqual([]);
  });
});
