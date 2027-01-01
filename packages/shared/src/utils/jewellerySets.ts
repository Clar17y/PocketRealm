import { JEWELLERY_SET_CONSTANTS } from '../constants/gameConstants';
import type { GameNumberKey, GameNumbers } from '../constants/gameNumbers';
import type { ItemStats } from '../types/item.types';

const { SMALL_BONUS_PIECES, BIG_BONUS_PIECES } = JEWELLERY_SET_CONSTANTS;

export interface JewellerySet {
  name: string;
  /** The names of its rings, necklaces and charms. A player can wear one of each. */
  pieces: readonly string[];
  /** The bonus counts for each of these stats. */
  stats: readonly (keyof ItemStats)[];
  smallBonus: GameNumberKey;
  bigBonus: GameNumberKey;
}

/** Unlike the raid sets, they count in every fight, and their Luck in crafting and gathering too. */
export const JEWELLERY_SETS: readonly JewellerySet[] = [
  {
    name: 'Might',
    pieces: [
      "Warlord's Signet", "Death Knight's Ring",
      'Wolf Fang Necklace', 'Coven Amulet',
      'Storm Crystal Charm', 'Spectral Lantern',
    ],
    stats: ['attack', 'rangedPower', 'magicPower'],
    smallBonus: 'JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS',
    bigBonus: 'JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS',
  },
  {
    name: 'Stone',
    pieces: ['Golem Band', 'Primordial Shard Necklace', 'Crystal Core Charm'],
    stats: ['health'],
    smallBonus: 'JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS',
    bigBonus: 'JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS',
  },
  {
    name: 'Wind',
    pieces: ['Sprite Dust Ring', "Naga Queen's Ring", 'Windsong Necklace', 'Fae Crown', "Windcaller's Charm"],
    stats: ['dodge'],
    smallBonus: 'JEWELLERY_SET_CONSTANTS.WIND_SMALL_BONUS',
    bigBonus: 'JEWELLERY_SET_CONSTANTS.WIND_BIG_BONUS',
  },
  {
    name: 'Fortune',
    pieces: ["Bandit's Lucky Ring", 'Pixie Dust Ring', 'Clover Pendant', 'Goblin Trinket Charm'],
    stats: ['luck'],
    smallBonus: 'JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS',
    bigBonus: 'JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS',
  },
];

export function countWornPieces(set: JewellerySet, wornNames: readonly string[]): number {
  return wornNames.filter((name) => set.pieces.includes(name)).length;
}

/** What so many pieces of a set add to the stats of the gear. */
export function getJewellerySetBonus(set: JewellerySet, pieces: number, numbers: GameNumbers): ItemStats {
  if (pieces < SMALL_BONUS_PIECES) return {};
  const bonus = numbers[pieces < BIG_BONUS_PIECES ? set.smallBonus : set.bigBonus];
  return Object.fromEntries(set.stats.map((stat) => [stat, bonus]));
}

/** The set that a piece belongs to, unless its bonuses are switched off. */
export function findJewellerySet(name: string, numbers: GameNumbers): JewellerySet | undefined {
  return JEWELLERY_SETS.find((set) => set.pieces.includes(name) && (numbers[set.smallBonus] > 0 || numbers[set.bigBonus] > 0));
}

/** What the set of a player adds to the stats of the gear. Expects the names of all worn pieces that are not broken. */
export function getJewellerySetStats(wornNames: readonly string[], numbers: GameNumbers): ItemStats {
  // Nobody can have two sets, because there are only three slots for jewellery
  const set = JEWELLERY_SETS.find((candidate) => countWornPieces(candidate, wornNames) >= SMALL_BONUS_PIECES);
  return set ? getJewellerySetBonus(set, countWornPieces(set, wornNames), numbers) : {};
}
