import {
  DUNGEON_CONSTANTS,
  ENCOUNTER_SITE_CONSTANTS,
  type DungeonBonusId,
  type EncounterMobRole,
} from '@pocketrealm/shared';
import type { ChestRarity } from '../exploration/encounterChest';
import { sumDungeonBonus } from './dungeonBonuses';

const { LOOT } = DUNGEON_CONSTANTS;

/** The chest that the finds of a floor come from. */
export function getDungeonLootRarity(floor: number): ChestRarity {
  const rarities = Object.entries(LOOT.RARITY_FROM_FLOOR) as [ChestRarity, number][];
  return rarities.reduce((best, [rarity, fromFloor]) => (floor >= fromFloor ? rarity : best), 'common' as ChestRarity);
}

/** The difficulty of the zones whose chests suit a player of this level. */
export function getDungeonLootDifficulty(playerLevel: number): number {
  return Math.max(1, LOOT.DIFFICULTY_FROM_LEVEL.filter((fromLevel) => playerLevel >= fromLevel).length);
}

/** How many finds a cleared floor pays. What is left of a whole one is the chance of another. */
export function rollDungeonLootCount(
  roles: readonly EncounterMobRole[],
  bonuses: readonly DungeonBonusId[],
  byHand: boolean,
  rng: () => number = Math.random,
): number {
  const rolls = roles.reduce((sum, role) => sum + LOOT.ROLLS_PER_MOB + LOOT.LEADER_ROLLS[role], 0);
  const expected = rolls
    * (1 + sumDungeonBonus(bonuses, 'lootPercent') / 100)
    * (byHand ? 1 : ENCOUNTER_SITE_CONSTANTS.AUTO_RESOLVE_DROP_MULTIPLIER);
  const whole = Math.floor(expected);
  return whole + (rng() < expected - whole ? 1 : 0);
}

/** Percent of the loot that a defeat costs. */
export function getDungeonLootLoss(bonuses: readonly DungeonBonusId[]): number {
  return Math.max(0, DUNGEON_CONSTANTS.DEFEAT_LOOT_LOSS_PERCENT - sumDungeonBonus(bonuses, 'safeLootPoints'));
}

/** What a player keeps after a defeat. Halves are rounded up, so nobody loses a single item. */
export function keepDungeonLootAfterDefeat<T extends { quantity: number }>(
  loot: readonly T[],
  bonuses: readonly DungeonBonusId[],
): T[] {
  const lost = getDungeonLootLoss(bonuses);
  return loot
    .map((entry) => ({ ...entry, quantity: Math.floor((entry.quantity * (100 - lost) + 50) / 100) }))
    .filter((entry) => entry.quantity > 0);
}
