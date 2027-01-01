import type { GameNumberKey, GameNumbers } from '../constants/gameNumbers';
import { ATTRIBUTE_TYPES, type AttributeType } from '../types/player.types';

/** The number that decides what a point of a newer attribute is worth. At 0 the game doesn't have the attribute. */
const NUMBER_BY_NEW_ATTRIBUTE: Partial<Record<AttributeType, GameNumberKey>> = {
  spirit: 'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT',
  speed: 'CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED',
  perception: 'CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION',
};

/** The attributes that players can put points into now. */
export function getAvailableAttributes(numbers: GameNumbers): AttributeType[] {
  return ATTRIBUTE_TYPES.filter((attribute) => {
    const key = NUMBER_BY_NEW_ATTRIBUTE[attribute];
    return !key || numbers[key] > 0;
  });
}
