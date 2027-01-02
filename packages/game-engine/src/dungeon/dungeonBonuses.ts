import {
  DUNGEON_BONUSES,
  DUNGEON_CONSTANTS,
  type DungeonBonusEffect,
  type DungeonBonusId,
  type RaidParticipant,
} from '@pocketrealm/shared';
import { getDungeonFloorRole } from './dungeonFloor';
import { getDungeonCurveValue, getDungeonMobLevel } from './dungeonMobs';

export interface DungeonVitals {
  hp: number;
  stamina: number;
  mana: number;
}

/** The player's maximum without the bonuses of the dungeon. */
export interface DungeonMaximums {
  maxHp: number;
  maxStamina: number;
  maxMana: number;
}

export function isDungeonBonusId(value: unknown): value is DungeonBonusId {
  return typeof value === 'string' && Object.hasOwn(DUNGEON_BONUSES, value);
}

/** One effect of all bonuses together. A bonus taken again adds less than the time before. */
export function sumDungeonBonus(bonuses: readonly DungeonBonusId[], effect: keyof DungeonBonusEffect): number {
  const shares = new Map<DungeonBonusId, number>();
  return bonuses.reduce((sum, id) => {
    const share = shares.get(id) ?? 1;
    shares.set(id, share * DUNGEON_CONSTANTS.REPEATED_BONUS_SHARE);
    const effects: DungeonBonusEffect = DUNGEON_BONUSES[id].effect;
    return sum + (effects[effect] ?? 0) * share;
  }, 0);
}

/** Percent of a whole number, rounded to the nearest one. */
function percentOf(value: number, percent: number): number {
  return Math.floor((value * percent + 50) / 100);
}

export function getDungeonMaxHp(maxHp: number, bonuses: readonly DungeonBonusId[]): number {
  return percentOf(maxHp, 100 + sumDungeonBonus(bonuses, 'maxHpPercent'));
}

/** The bonuses change the player's values before the fight. The rounds themselves know nothing about them. */
export function applyDungeonBonuses(
  participant: RaidParticipant,
  bonuses: readonly DungeonBonusId[],
  playerLevel: number,
  floor: number,
): RaidParticipant {
  const sum = (effect: keyof DungeonBonusEffect) => sumDungeonBonus(bonuses, effect);
  const { stats } = participant;
  const maxHp = getDungeonMaxHp(participant.maxHp, bonuses);
  const damage = 100 + sum('damagePercent') + (getDungeonFloorRole(floor) === 'trash' ? 0 : sum('leaderDamagePercent'));
  const defence = 100 + sum('defencePercent');
  const regen = 100 + sum('regenPercent');
  const mobAccuracy = getDungeonCurveValue('accuracy', getDungeonMobLevel(playerLevel));

  return {
    ...participant,
    maxHp,
    staminaRegenPerRound: (participant.staminaRegenPerRound * regen) / 100,
    manaRegenPerRound: (participant.manaRegenPerRound * regen) / 100,
    stats: {
      ...stats,
      maxHp,
      damageMin: percentOf(stats.damageMin, damage),
      damageMax: percentOf(stats.damageMax, damage),
      defence: percentOf(stats.defence, defence),
      magicDefence: percentOf(stats.magicDefence, defence),
      dodge: stats.dodge + Math.floor((mobAccuracy * sum('avoidPercent')) / 10_000),
      critChance: (stats.critChance ?? 0) + sum('critChancePoints') / 100,
      critDamage: (stats.critDamage ?? 0) + sum('critDamagePoints') / 100,
    },
  };
}

function restore(now: number, max: number, percent: number): number {
  return Math.min(max, Math.floor(now) + percentOf(max, percent));
}

/** The rest after a floor. */
export function restAfterDungeonFloor(
  vitals: DungeonVitals,
  maximums: DungeonMaximums,
  bonuses: readonly DungeonBonusId[],
): DungeonVitals {
  const { REST } = DUNGEON_CONSTANTS;
  return {
    hp: restore(vitals.hp, getDungeonMaxHp(maximums.maxHp, bonuses), REST.hp + sumDungeonBonus(bonuses, 'restHpPercent')),
    stamina: restore(vitals.stamina, maximums.maxStamina, REST.stamina),
    mana: restore(vitals.mana, maximums.maxMana, REST.mana),
  };
}

/** What a new bonus does at once. `bonuses` are those from before. */
export function takeDungeonBonus(
  vitals: DungeonVitals,
  maximums: DungeonMaximums,
  bonuses: readonly DungeonBonusId[],
  chosen: DungeonBonusId,
): DungeonVitals {
  const effect: DungeonBonusEffect = DUNGEON_BONUSES[chosen].effect;
  const maxHpBefore = getDungeonMaxHp(maximums.maxHp, bonuses);
  const maxHp = getDungeonMaxHp(maximums.maxHp, [...bonuses, chosen]);
  return {
    hp: restore(vitals.hp + maxHp - maxHpBefore, maxHp, effect.healPercent ?? 0),
    stamina: restore(vitals.stamina, maximums.maxStamina, effect.refillPercent ?? 0),
    mana: restore(vitals.mana, maximums.maxMana, effect.refillPercent ?? 0),
  };
}
