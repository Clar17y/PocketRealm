import { describe, expect, it } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '../constants/gameNumbers';
import { getRequiredAttribute } from './gearRequirements';

const numbers = {
  ...ORIGINAL_GAME_NUMBERS,
  'EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL': 0.75,
  'EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL': 0.5,
};

const armor = (weightClass: string | null, slot = 'chest', requiredLevel = 30) =>
  ({ itemType: 'armor', slot, weightClass, requiredSkill: null, requiredLevel });
const weapon = (requiredSkill: string | null, requiredLevel = 25) =>
  ({ itemType: 'weapon', slot: 'main_hand', weightClass: null, requiredSkill, requiredLevel });

describe('getRequiredAttribute', () => {
  it.each([
    ['heavy', 'strength'],
    ['medium', 'dexterity'],
    ['light', 'intelligence'],
  ])('asks for the attribute of %s armor', (weightClass, attribute) => {
    expect(getRequiredAttribute(armor(weightClass), numbers)).toEqual({ attribute, points: 22 });
  });

  it.each([
    ['melee', 'strength'],
    ['ranged', 'dexterity'],
    ['magic', 'intelligence'],
  ])('asks for the attribute of %s weapons', (skill, attribute) => {
    expect(getRequiredAttribute(weapon(skill), numbers)).toEqual({ attribute, points: 12 });
  });

  it.each(['head', 'chest', 'gloves', 'belt', 'legs', 'boots'])('asks for points for the slot %s', (slot) => {
    expect(getRequiredAttribute(armor('heavy', slot), numbers)?.points).toBe(22);
  });

  it.each([
    ['a shield', armor('heavy', 'off_hand')],
    ['a ring', armor(null, 'ring')],
    ['armor without a weight', armor(null)],
    ['a weapon without a skill', weapon(null)],
    ['a piece that is worth less than one point', armor('heavy', 'chest', 1)],
    ['a piece without a level', { itemType: 'armor', slot: 'chest', weightClass: 'heavy' }],
  ])('asks for nothing for %s', (_name, item) => {
    expect(getRequiredAttribute(item, numbers)).toBeNull();
  });

  it('asks for nothing with the original numbers', () => {
    expect(getRequiredAttribute(armor('heavy'), ORIGINAL_GAME_NUMBERS)).toBeNull();
    expect(getRequiredAttribute(weapon('magic'), ORIGINAL_GAME_NUMBERS)).toBeNull();
  });
});
