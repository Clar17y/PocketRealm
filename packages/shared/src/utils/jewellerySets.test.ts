import { describe, expect, it } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '../constants/gameNumbers';
import { findJewellerySet, getJewellerySetStats, JEWELLERY_SETS } from './jewellerySets';

const numbers = {
  ...ORIGINAL_GAME_NUMBERS,
  'JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS': 21,
  'JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS': 31,
  'JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS': 22,
  'JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS': 32,
  'JEWELLERY_SET_CONSTANTS.WIND_SMALL_BONUS': 23,
  'JEWELLERY_SET_CONSTANTS.WIND_BIG_BONUS': 33,
  'JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS': 24,
  'JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS': 34,
};

describe('getJewellerySetStats', () => {
  it.each([
    [["Death Knight's Ring", 'Wolf Fang Necklace', 'Spectral Lantern'], ['attack', 'rangedPower', 'magicPower'], 21, 31],
    [['Golem Band', 'Primordial Shard Necklace', 'Crystal Core Charm'], ['health'], 22, 32],
    [["Naga Queen's Ring", 'Windsong Necklace', 'Fae Crown'], ['dodge'], 23, 33],
    [['Pixie Dust Ring', 'Clover Pendant', 'Goblin Trinket Charm'], ['luck'], 24, 34],
  ])('gives the bonuses for two and for three of %j', ([ring, neck, charm], stats, small, big) => {
    const bonus = (value: number) => Object.fromEntries(stats.map((stat) => [stat, value]));
    const other = ['Iron Helmet', 'Ancient Ring'];

    expect(getJewellerySetStats([...other, neck], numbers)).toEqual({});
    for (const pair of [[ring, neck], [ring, charm], [neck, charm]]) {
      expect(getJewellerySetStats([...other, ...pair], numbers)).toEqual(bonus(small));
    }
    expect(getJewellerySetStats([charm, 'Iron Helmet', neck, ring], numbers)).toEqual(bonus(big));
  });

  it('gives nothing for pieces of different sets', () => {
    expect(getJewellerySetStats(['Golem Band', 'Clover Pendant', 'Fae Crown'], numbers)).toEqual({});
  });

  it('gives the bonus of the two pieces that belong together', () => {
    expect(getJewellerySetStats(['Golem Band', 'Windsong Necklace', 'Fae Crown'], numbers)).toEqual({ dodge: 23 });
  });
});

describe('findJewellerySet', () => {
  it('finds the set of a piece', () => {
    expect(findJewellerySet('Fae Crown', numbers)?.name).toBe('Wind');
    expect(findJewellerySet('Ancient Ring', numbers)).toBeUndefined();
  });

  it('finds no set that has no bonuses', () => {
    expect(findJewellerySet('Fae Crown', ORIGINAL_GAME_NUMBERS)).toBeUndefined();
  });
});

describe('JEWELLERY_SETS', () => {
  it('has each piece in one set only', () => {
    const pieces = JEWELLERY_SETS.flatMap((set) => set.pieces);
    expect(new Set(pieces).size).toBe(pieces.length);
  });
});
