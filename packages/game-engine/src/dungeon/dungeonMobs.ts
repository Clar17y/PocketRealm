import { DUNGEON_CONSTANTS, normalizeEncounterMobRole, type MobTemplate } from '@pocketrealm/shared';

type CurveName = keyof typeof DUNGEON_CONSTANTS.MOB_LEVEL_CURVES;

/** HP and damage of the monsters on a floor, in percent of a monster of the player's level. */
export function getDungeonStrengthPercent(floor: number): number {
  const { start, perFloor, squareDivisor } = DUNGEON_CONSTANTS.STRENGTH;
  const deeper = floor - 1;
  return start + perFloor * deeper + Math.floor((deeper * deeper) / squareDivisor);
}

/** A value of an ordinary monster of this level, in hundredths. */
export function getDungeonCurveValue(curve: CurveName, level: number): number {
  const { base, perLevel } = DUNGEON_CONSTANTS.MOB_LEVEL_CURVES[curve];
  return base + perLevel * level;
}

/** The level of the monsters for a player. Above the level of the best gear, players grow more slowly, so they do too. */
export function getDungeonMobLevel(playerLevel: number): number {
  const { from, divisor } = DUNGEON_CONSTANTS.SLOWER_LEVELS;
  return playerLevel <= from ? playerLevel : from + Math.floor((playerLevel - from) / divisor);
}

/**
 * Brings a monster to the player's level and to the strength of the floor. `familyRole` is its place in its family: the
 * named elites and mini-bosses are stronger by themselves, which is taken out here. Whole numbers only, so that every
 * server gets the same monster.
 */
export function scaleDungeonMob<TMob extends MobTemplate>(
  mob: TMob,
  familyRole: string,
  playerLevel: number,
  floor: number,
): TMob {
  const strength = getDungeonStrengthPercent(floor);
  const level = getDungeonMobLevel(playerLevel);
  const role = normalizeEncounterMobRole(familyRole) ?? 'trash';
  const named = role === 'trash' ? { hp: 100, damage: 100, defence: 100 } : DUNGEON_CONSTANTS.NAMED_MOB_PERCENT[role];

  const scale = (value: number, curve: CurveName, percent: number, divisor: number, minimum: number) => Math.max(
    minimum,
    Math.floor(
      (value * getDungeonCurveValue(curve, level) * percent) / (getDungeonCurveValue(curve, mob.level) * divisor),
    ),
  );

  const damageMin = scale(mob.damageMin, 'damage', strength, named.damage, 1);
  return {
    ...mob,
    hp: scale(mob.hp, 'hp', strength, named.hp, 1),
    accuracy: scale(mob.accuracy, 'accuracy', 100, 100, 1),
    defence: scale(mob.defence, 'defence', 100, named.defence, 0),
    magicDefence: scale(mob.magicDefence, 'defence', 100, named.defence, 0),
    evasion: scale(mob.evasion, 'accuracy', 100, 100, 0),
    damageMin,
    damageMax: Math.max(damageMin, scale(mob.damageMax, 'damage', strength, named.damage, 1)),
    xpReward: scale(mob.xpReward, 'xp', DUNGEON_CONSTANTS.XP_PERCENT, named.hp, 1),
  };
}
