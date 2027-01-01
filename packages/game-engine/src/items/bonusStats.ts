import {
  BONUS_STAT_CONSTANTS,
  type BonusStat,
  type ItemRarity,
  type ItemStats,
  type PowerStat,
} from '@pocketrealm/shared';
import { randomUnit } from '../utils/math';
import { getBonusSlotCount } from './itemRarity';

/** What the bonuses of a piece depend on. The template of every item has it. */
export interface BonusGear {
  slot: string | null;
  requiredLevel: number;
  weightClass: string | null;
  baseStats: ItemStats | null;
}

/** Rolls from 0 to 1 for tests, one for each bonus. Missing ones are random. */
export interface BonusRolls {
  stats?: number[];
  sizes?: number[];
}

const { SIZE_PER_LEVEL, SIZE_SPREAD, FIXED_RANGE } = BONUS_STAT_CONSTANTS;
const STATS_BY_SLOT: Partial<Record<string, readonly BonusStat[]>> = BONUS_STAT_CONSTANTS.STATS_BY_SLOT;
const SHARE_OF_OWN: Partial<Record<string, { stat: BonusStat; min: number; max: number }>> = BONUS_STAT_CONSTANTS.SHARE_OF_OWN;

const POWER_STATS: PowerStat[] = ['attack', 'rangedPower', 'magicPower'];
const POWER_BY_WEIGHT_CLASS: Partial<Record<string, PowerStat>> = {
  heavy: 'attack',
  medium: 'rangedPower',
  light: 'magicPower',
};

/** The bonuses that a piece can get. None if it can't be worn. */
export function getPossibleBonuses({ slot }: BonusGear): readonly BonusStat[] {
  return STATS_BY_SLOT[slot ?? ''] ?? [];
}

/** The stats that a bonus raises. Power is the one that the piece has, else the one of its weight class, else all three. */
export function getBonusStats(bonus: BonusStat, { baseStats, weightClass }: BonusGear): Array<keyof ItemStats> {
  if (bonus !== 'power') return [bonus];
  const own = POWER_STATS.filter((stat) => baseStats?.[stat]);
  const ofWeightClass = POWER_BY_WEIGHT_CLASS[weightClass ?? ''];
  if (own.length > 0) return own;
  return ofWeightClass ? [ofWeightClass] : POWER_STATS;
}

const between = (min: number, max: number, roll: number) => min + roll * (max - min);

function sizeOf(bonus: BonusStat, gear: BonusGear, roll: number): number {
  if (bonus === 'critChance' || bonus === 'critDamage') {
    const { min, max } = FIXED_RANGE[bonus];
    return Math.round(between(min, max, roll) * 100) / 100;
  }
  const share = SHARE_OF_OWN[gear.slot ?? ''];
  const size = share?.stat === bonus
    ? (gear.baseStats?.[getBonusStats(bonus, gear)[0]!] ?? 0) * between(share.min, share.max, roll)
    : gear.requiredLevel * SIZE_PER_LEVEL[bonus] * between(1 - SIZE_SPREAD, 1 + SIZE_SPREAD, roll);
  return Math.max(1, Math.round(size));
}

/** The smallest and the biggest size of a bonus on this piece */
export function getBonusRange(bonus: BonusStat, gear: BonusGear): { min: number; max: number } {
  return { min: sizeOf(bonus, gear, 0), max: sizeOf(bonus, gear, 1) };
}

export function addStats(first: ItemStats, second: ItemStats): ItemStats {
  const sum = { ...first };
  for (const [stat, value] of Object.entries(second) as Array<[keyof ItemStats, number]>) {
    sum[stat] = (sum[stat] ?? 0) + value;
  }
  return sum;
}

/**
 * Rolls `count` bonuses for a piece that already has the bonus stats `present`, and returns only the new ones. No stat comes
 * twice as long as the slot offers another one. Null if the piece can't have bonuses.
 */
export function rollBonusStats(
  gear: BonusGear,
  count: number,
  present: ItemStats = {},
  rolls: BonusRolls = {},
): ItemStats | null {
  const bonuses = getPossibleBonuses(gear);
  if (bonuses.length === 0 || count < 1) return null;

  let added: ItemStats = {};
  for (let i = 0; i < count; i++) {
    const left = bonuses.filter((bonus) => !getBonusStats(bonus, gear).some((stat) => present[stat] || added[stat]));
    const choices = left.length > 0 ? left : bonuses;
    const bonus = choices[Math.floor(randomUnit(rolls.stats?.[i]) * choices.length)]!;
    const size = sizeOf(bonus, gear, randomUnit(rolls.sizes?.[i]));
    added = addStats(added, Object.fromEntries(getBonusStats(bonus, gear).map((stat) => [stat, size])));
  }
  return added;
}

/** All bonus stats of a new piece: one for uncommon up to four for legendary, null for common. */
export function rollBonusStatsForRarity(gear: BonusGear, rarity: ItemRarity, rolls?: BonusRolls): ItemStats | null {
  return rollBonusStats(gear, getBonusSlotCount(rarity), {}, rolls);
}
