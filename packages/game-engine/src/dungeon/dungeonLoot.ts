import {
  DUNGEON_CONSTANTS,
  ENCOUNTER_SITE_CONSTANTS,
  type DungeonBonusId,
  type EncounterMobRole,
} from '@pocketrealm/shared';
import { sumDungeonBonus } from './dungeonBonuses';

const { LOOT } = DUNGEON_CONSTANTS;

/** How often a monster drops something on this floor, before bonuses. */
export function getDungeonDrops(role: EncounterMobRole, floor: number): number {
  return LOOT.DROPS[role] * (1 + (floor - 1) / LOOT.FLOORS_PER_DROP);
}

/** How often a beaten monster drops something. What is left of a whole number is the chance of one more. */
export function rollDungeonDrops(
  role: EncounterMobRole,
  floor: number,
  bonuses: readonly DungeonBonusId[],
  byHand: boolean,
  rng: () => number = Math.random,
): number {
  const expected = getDungeonDrops(role, floor)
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
