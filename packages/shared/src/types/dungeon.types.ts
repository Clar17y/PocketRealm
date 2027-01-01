import type { EncounterMobRole } from './encounter.types';

/** What a bonus helps with. After each floor the player chooses between one of each kind. */
export type DungeonBonusKind = 'might' | 'guard' | 'fortune';

/** What one bonus of its kind adds. Taken twice, it adds twice as much. */
export interface DungeonBonusEffect {
  /** Percent of the player's own value */
  damagePercent?: number;
  defencePercent?: number;
  maxHpPercent?: number;
  /** Percent more damage on floors with an elite or a mini-boss */
  leaderDamagePercent?: number;
  /** Percentage points */
  critChancePoints?: number;
  critDamagePoints?: number;
  /** Percent of the stamina and mana that come back each round */
  regenPercent?: number;
  /** Avoidance, in percent of the accuracy of an ordinary monster */
  avoidPercent?: number;
  /** Percent of maximum HP that come back after each floor, on top of the usual rest */
  restHpPercent?: number;
  /** At once: percent of maximum HP */
  healPercent?: number;
  /** At once: percent of maximum stamina and mana */
  refillPercent?: number;
  /** Percent more loot on the floors that follow */
  lootPercent?: number;
  /** Percentage points of the loot that a defeat costs less */
  safeLootPoints?: number;
}

export interface DungeonBonusDefinition {
  kind: DungeonBonusKind;
  name: string;
  description: string;
  effect: DungeonBonusEffect;
}

/** A monster of a floor, as the database keeps it for the week */
export interface DungeonMobSlot {
  slot: number;
  mobTemplateId: string;
  role: EncounterMobRole;
  prefix: string | null;
}
