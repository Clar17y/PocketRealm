import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAYER_ATTRIBUTES, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { getGearRequirements } from './gearRequirements';

const numbers = {
  ...ORIGINAL_GAME_NUMBERS,
  'EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL': 0.75,
  'EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL': 0.5,
};
const plate = { itemType: 'armor', slot: 'chest', weightClass: 'heavy', requiredLevel: 30 };
const staff = { itemType: 'weapon', slot: 'main_hand', requiredSkill: 'magic', requiredLevel: 20 };

const wearer = (level: number, points: number) => ({
  characterLevel: level,
  attributes: { ...DEFAULT_PLAYER_ATTRIBUTES, strength: points, intelligence: points },
  skills: [{ skillType: 'melee', level: 99 }, { skillType: 'magic', level }],
});

describe('getGearRequirements', () => {
  it('asks for a character level and points for armor', () => {
    expect(getGearRequirements(plate, wearer(30, 21), numbers)).toEqual([
      { text: 'Requires character level 30', isMet: true },
      { text: 'Requires 22 strength', isMet: false },
    ]);
    expect(getGearRequirements(plate, wearer(29, 22), numbers).map(({ isMet }) => isMet)).toEqual([false, true]);
  });

  it('asks for a skill level and points for a weapon', () => {
    expect(getGearRequirements(staff, wearer(19, 10), numbers)).toEqual([
      { text: 'Requires magic level 20', isMet: false },
      { text: 'Requires 10 intelligence', isMet: true },
    ]);
    expect(getGearRequirements(staff, wearer(20, 9), numbers).map(({ isMet }) => isMet)).toEqual([true, false]);
  });

  it('counts a skill that the player never used as level 1', () => {
    const newcomer = { ...wearer(1, 0), skills: [] };

    expect(getGearRequirements({ ...staff, requiredLevel: 1 }, newcomer, numbers)).toEqual([
      { text: 'Requires magic level 1', isMet: true },
    ]);
  });

  it('does not mention points with the original numbers', () => {
    expect(getGearRequirements(plate, wearer(30, 0), ORIGINAL_GAME_NUMBERS)).toEqual([
      { text: 'Requires character level 30', isMet: true },
    ]);
  });

  it('asks for nothing for things that nobody wears', () => {
    expect(getGearRequirements({ itemType: 'consumable', requiredLevel: 5 }, wearer(1, 0), numbers)).toEqual([]);
  });
});
