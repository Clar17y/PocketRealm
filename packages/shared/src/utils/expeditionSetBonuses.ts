import { EXPEDITION_SET_CONSTANTS } from '../constants/gameConstants';
import type { GameNumberKey, GameNumbers } from '../constants/gameNumbers';
import type { ExpeditionSetBonuses, ExpeditionSetId, ExpeditionShopItem } from '../types/expedition.types';

const { SMALL_BONUS_PIECES, BIG_BONUS_PIECES } = EXPEDITION_SET_CONSTANTS;

export function percentOf(value: number, percent: number): number {
  return Math.floor((value * percent) / 100);
}

/** Expects the set of each worn piece that is not broken. */
export function getExpeditionSetBonuses(
  wornSetIds: readonly (string | null)[],
  numbers: GameNumbers,
): ExpeditionSetBonuses {
  const wears = (setId: ExpeditionSetId, pieces: number) =>
    wornSetIds.filter((worn) => worn === setId).length >= pieces;
  const percentFor = (setId: ExpeditionSetId, pieces: number, key: GameNumberKey) =>
    wears(setId, pieces) ? numbers[key] : 0;

  return {
    maxHpPercent: percentFor('vanguard', SMALL_BONUS_PIECES, 'EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT'),
    critChancePercent: percentFor('sharpshooter', SMALL_BONUS_PIECES, 'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_CRIT_CHANCE_PERCENT'),
    manaRegenPercent: percentFor('arcanist', SMALL_BONUS_PIECES, 'EXPEDITION_SET_CONSTANTS.ARCANIST_MANA_REGEN_PERCENT'),
    counterTaunts: wears('vanguard', BIG_BONUS_PIECES),
    doubleHitPercent: percentFor('sharpshooter', BIG_BONUS_PIECES, 'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_DOUBLE_HIT_PERCENT'),
    healSplashPercent: percentFor('arcanist', BIG_BONUS_PIECES, 'EXPEDITION_SET_CONSTANTS.ARCANIST_HEAL_SPLASH_PERCENT'),
  };
}

export function getExpeditionSetBonusTexts(
  setId: ExpeditionSetId,
  numbers: GameNumbers,
): Pick<ExpeditionShopItem, 'setBonus2pc' | 'setBonus4pc'> {
  switch (setId) {
    case 'vanguard':
      return {
        setBonus2pc: `+${numbers['EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT']}% max HP`,
        setBonus4pc: 'Counter triggers AoE taunt',
      };
    case 'sharpshooter':
      return {
        setBonus2pc: `+${numbers['EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_CRIT_CHANCE_PERCENT']}% crit chance`,
        setBonus4pc: `${numbers['EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_DOUBLE_HIT_PERCENT']}% double-hit`,
      };
    case 'arcanist':
      return {
        setBonus2pc: `+${numbers['EXPEDITION_SET_CONSTANTS.ARCANIST_MANA_REGEN_PERCENT']}% mana regen`,
        setBonus4pc: `Heal splash ${numbers['EXPEDITION_SET_CONSTANTS.ARCANIST_HEAL_SPLASH_PERCENT']}% to lowest HP`,
      };
  }
}
