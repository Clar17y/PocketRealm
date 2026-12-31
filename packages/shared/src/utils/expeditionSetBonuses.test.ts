import { describe, expect, it } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '../constants/gameNumbers';
import { getExpeditionSetBonuses, getExpeditionSetBonusTexts, percentOf } from './expeditionSetBonuses';

const numbers = {
  ...ORIGINAL_GAME_NUMBERS,
  'EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT': 21,
  'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_CRIT_CHANCE_PERCENT': 22,
  'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_DOUBLE_HIT_PERCENT': 23,
  'EXPEDITION_SET_CONSTANTS.ARCANIST_MANA_REGEN_PERCENT': 24,
  'EXPEDITION_SET_CONSTANTS.ARCANIST_HEAL_SPLASH_PERCENT': 25,
};

const none = {
  maxHpPercent: 0,
  critChancePercent: 0,
  manaRegenPercent: 0,
  counterTaunts: false,
  doubleHitPercent: 0,
  healSplashPercent: 0,
};

const pieces = (setId: string, count: number) => Array<string>(count).fill(setId);

describe('getExpeditionSetBonuses', () => {
  it.each([
    ['vanguard', { maxHpPercent: 21 }, { counterTaunts: true }],
    ['sharpshooter', { critChancePercent: 22 }, { doubleHitPercent: 23 }],
    ['arcanist', { manaRegenPercent: 24 }, { healSplashPercent: 25 }],
  ])('gives the %s bonuses for two and for four pieces', (setId, small, big) => {
    const bonuses = [1, 2, 3, 4, 5].map((count) => getExpeditionSetBonuses(pieces(setId, count), numbers));

    expect(bonuses).toEqual([
      none,
      { ...none, ...small },
      { ...none, ...small },
      { ...none, ...small, ...big },
      { ...none, ...small, ...big },
    ]);
  });

  it('counts each set for itself, and no other gear', () => {
    expect(getExpeditionSetBonuses(['vanguard', null, 'arcanist', 'vanguard', 'arcanist', 'something'], numbers))
      .toEqual({ ...none, maxHpPercent: 21, manaRegenPercent: 24 });
    expect(getExpeditionSetBonuses(['vanguard', 'arcanist', 'sharpshooter', null, null], numbers)).toEqual(none);
    expect(getExpeditionSetBonuses([], numbers)).toEqual(none);
  });
});

describe('getExpeditionSetBonusTexts', () => {
  it('names the original percentages', () => {
    expect(getExpeditionSetBonusTexts('vanguard', ORIGINAL_GAME_NUMBERS))
      .toEqual({ setBonus2pc: '+10% max HP', setBonus4pc: 'Counter triggers AoE taunt' });
    expect(getExpeditionSetBonusTexts('sharpshooter', ORIGINAL_GAME_NUMBERS))
      .toEqual({ setBonus2pc: '+10% crit chance', setBonus4pc: '15% double-hit' });
    expect(getExpeditionSetBonusTexts('arcanist', ORIGINAL_GAME_NUMBERS))
      .toEqual({ setBonus2pc: '+15% mana regen', setBonus4pc: 'Heal splash 30% to lowest HP' });
  });

  it('names changed percentages', () => {
    expect(getExpeditionSetBonusTexts('vanguard', numbers).setBonus2pc).toBe('+21% max HP');
    expect(getExpeditionSetBonusTexts('sharpshooter', numbers))
      .toEqual({ setBonus2pc: '+22% crit chance', setBonus4pc: '23% double-hit' });
    expect(getExpeditionSetBonusTexts('arcanist', numbers))
      .toEqual({ setBonus2pc: '+24% mana regen', setBonus4pc: 'Heal splash 25% to lowest HP' });
  });
});

describe('percentOf', () => {
  it.each([
    [150, 10, 15],
    [159, 10, 15],
    [9, 10, 0],
    [100, 29, 29],
    [333, 0, 0],
    [333, 100, 333],
  ])('takes a part of %i', (value, percent, part) => {
    expect(percentOf(value, percent)).toBe(part);
  });
});
