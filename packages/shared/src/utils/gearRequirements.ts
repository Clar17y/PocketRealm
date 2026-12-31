import type { GameNumbers } from '../constants/gameNumbers';
import type { AttributeType } from '../types/player.types';

interface GearTemplate {
  itemType: string;
  slot?: string | null;
  weightClass?: string | null;
  requiredSkill?: string | null;
  requiredLevel?: number | null;
}

interface RequiredAttribute {
  attribute: AttributeType;
  points: number;
}

/** Shields have a weight class too, but ask for no attribute. */
const ARMOR_SLOTS = ['head', 'chest', 'gloves', 'belt', 'legs', 'boots'];

const ATTRIBUTE_BY_ARMOR_WEIGHT: Partial<Record<string, AttributeType>> = {
  heavy: 'strength',
  medium: 'dexterity',
  light: 'intelligence',
};

const ATTRIBUTE_BY_WEAPON_SKILL: Partial<Record<string, AttributeType>> = {
  melee: 'strength',
  ranged: 'dexterity',
  magic: 'intelligence',
};

function getAttribute({ itemType, slot, weightClass, requiredSkill }: GearTemplate): AttributeType | undefined {
  if (itemType === 'weapon') return ATTRIBUTE_BY_WEAPON_SKILL[requiredSkill ?? ''];
  return ARMOR_SLOTS.includes(slot ?? '') ? ATTRIBUTE_BY_ARMOR_WEIGHT[weightClass ?? ''] : undefined;
}

/** The attribute points a player needs to put a piece on, besides its level. Null if it asks for none. */
export function getRequiredAttribute(item: GearTemplate, numbers: GameNumbers): RequiredAttribute | null {
  const perLevel = item.itemType === 'weapon'
    ? numbers['EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL']
    : numbers['EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL'];
  const attribute = getAttribute(item);
  const points = Math.floor((item.requiredLevel ?? 0) * perLevel);
  return attribute && points > 0 ? { attribute, points } : null;
}
