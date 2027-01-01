import { describe, expect, it } from 'vitest';
import type { ItemStats } from '@pocketrealm/shared';
import {
  addStats,
  getBonusRange,
  getPossibleBonuses,
  rollBonusStats,
  rollBonusStatsForRarity,
  type BonusGear,
} from './bonusStats';

const gear = (slot: string | null, rest: Partial<BonusGear> = {}): BonusGear => ({
  slot,
  requiredLevel: 20,
  weightClass: null,
  baseStats: {},
  ...rest,
});

const sword = gear('main_hand', { weightClass: 'heavy', baseStats: { attack: 40 } });

describe('getPossibleBonuses', () => {
  it('depends on the slot', () => {
    expect(getPossibleBonuses(gear('main_hand'))).toEqual(['power', 'critChance', 'critDamage', 'accuracy']);
    expect(getPossibleBonuses(gear('chest'))).toEqual(['armor', 'magicDefence', 'health', 'dodge']);
    expect(getPossibleBonuses(gear('ring'))).toEqual(['luck', 'critChance', 'critDamage', 'health', 'accuracy']);
  });

  it('is empty for what nobody can wear', () => {
    expect(getPossibleBonuses(gear(null))).toEqual([]);
    expect(getPossibleBonuses(gear('unknown'))).toEqual([]);
  });
});

describe('getBonusRange', () => {
  it('grows with the level of the piece', () => {
    expect(getBonusRange('armor', gear('chest', { requiredLevel: 10 }))).toEqual({ min: 1, max: 3 });
    expect(getBonusRange('armor', gear('chest', { requiredLevel: 30 }))).toEqual({ min: 4, max: 8 });
  });

  it('is never below 1', () => {
    expect(getBonusRange('dodge', gear('boots', { requiredLevel: 1 }))).toEqual({ min: 1, max: 1 });
  });

  it('is a share of the own power for weapons', () => {
    expect(getBonusRange('power', sword)).toEqual({ min: 2, max: 4 });
    expect(getBonusRange('power', gear('main_hand', { baseStats: { magicPower: 70 } }))).toEqual({ min: 4, max: 7 });
  });

  it('is a share of the own slots for backpacks, but not for belts', () => {
    expect(getBonusRange('inventorySlots', gear('backpack', { baseStats: { inventorySlots: 20 } }))).toEqual({ min: 2, max: 6 });
    expect(getBonusRange('inventorySlots', gear('belt', { baseStats: { inventorySlots: 20 } }))).toEqual({ min: 1, max: 2 });
  });

  it('is the same at every level for crits', () => {
    for (const requiredLevel of [1, 30]) {
      expect(getBonusRange('critChance', gear('ring', { requiredLevel }))).toEqual({ min: 0.02, max: 0.04 });
      expect(getBonusRange('critDamage', gear('ring', { requiredLevel }))).toEqual({ min: 0.15, max: 0.25 });
    }
  });
});

describe('addStats', () => {
  it('sums up without changing its input', () => {
    const first: ItemStats = { attack: 2, luck: 1 };
    expect(addStats(first, { luck: 2, armor: 3 })).toEqual({ attack: 2, luck: 3, armor: 3 });
    expect(first).toEqual({ attack: 2, luck: 1 });
  });
});

describe('rollBonusStats', () => {
  it.each<{ name: string; piece: BonusGear; expected: ItemStats }>([
    { name: 'the own one of a weapon', piece: sword, expected: { attack: 2 } },
    {
      name: 'the own one of gloves, whatever their weight',
      piece: gear('gloves', { weightClass: 'heavy', baseStats: { rangedPower: 3 } }),
      expected: { rangedPower: 1 },
    },
    { name: 'the one of the weight class', piece: gear('gloves', { weightClass: 'light' }), expected: { magicPower: 1 } },
    { name: 'all three for what everybody can use', piece: gear('gloves'), expected: { attack: 1, rangedPower: 1, magicPower: 1 } },
  ])('gives power: $name', ({ piece, expected }) => {
    expect(rollBonusStats(piece, 1, {}, { stats: [0], sizes: [0] })).toEqual(expected);
  });

  it('gives every stat once before one comes twice', () => {
    for (let i = 0; i < 50; i++) {
      expect(Object.keys(rollBonusStats(gear('head'), 4)!).sort()).toEqual(['armor', 'dodge', 'health', 'magicDefence']);
    }
    const backpack = gear('backpack', { baseStats: { inventorySlots: 10 } });
    expect(rollBonusStats(backpack, 4, {}, { stats: [0, 0, 0, 0], sizes: [0, 0, 0, 0] })).toEqual({ inventorySlots: 3, luck: 1 });
  });

  it('leaves out what the piece already has, and returns only what is new', () => {
    const present = { attack: 3, critChance: 0.03, critDamage: 0.2 };
    expect(rollBonusStats(sword, 1, present, { stats: [0], sizes: [0.5] })).toEqual({ accuracy: 2 });
  });

  it('returns null if there is nothing to roll', () => {
    expect(rollBonusStats(sword, 0)).toBeNull();
    expect(rollBonusStats(gear(null), 2)).toBeNull();
  });
});

describe('rollBonusStatsForRarity', () => {
  it.each([
    ['uncommon', 1],
    ['rare', 2],
    ['epic', 3],
    ['legendary', 4],
  ] as const)('gives %s gear %i bonuses', (rarity, count) => {
    expect(Object.keys(rollBonusStatsForRarity(sword, rarity)!)).toHaveLength(count);
  });

  it('gives common gear none', () => {
    expect(rollBonusStatsForRarity(sword, 'common')).toBeNull();
  });
});
