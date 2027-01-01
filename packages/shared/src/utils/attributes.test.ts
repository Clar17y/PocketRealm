import { describe, expect, it } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '../constants/gameNumbers';
import { getAvailableAttributes } from './attributes';

const FIRST_SIX = ['vitality', 'strength', 'dexterity', 'intelligence', 'luck', 'evasion'];

describe('getAvailableAttributes', () => {
  it('leaves out the newer attributes while a point in them does nothing', () => {
    expect(getAvailableAttributes(ORIGINAL_GAME_NUMBERS)).toEqual(FIRST_SIX);
  });

  it.each([
    ['CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT', 5, 'spirit'],
    ['CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED', 0.0125, 'speed'],
    ['CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION', 0.03, 'perception'],
  ])('offers an attribute when %s is %s', (key, value, attribute) => {
    expect(getAvailableAttributes({ ...ORIGINAL_GAME_NUMBERS, [key]: value })).toEqual([...FIRST_SIX, attribute]);
  });
});
