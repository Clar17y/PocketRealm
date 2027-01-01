import type { ActionDefinition, BossActiveEffect, CombatPotion } from '@pocketrealm/shared';

export type ResourcePotionType = 'hp' | 'stamina' | 'mana';

export function isResourcePotionType(
  potionType: CombatPotion['potionType'],
): potionType is ResourcePotionType {
  return potionType === 'hp' || potionType === 'stamina' || potionType === 'mana';
}

export function findStrongestResourcePotionIndex(
  potions: readonly CombatPotion[],
  potionType: ResourcePotionType,
  usedIndices?: ReadonlySet<number>,
): number {
  let bestIndex = -1;
  let bestHealAmount = Number.NEGATIVE_INFINITY;

  for (let index = 0; index < potions.length; index += 1) {
    if (usedIndices?.has(index)) continue;

    const potion = potions[index];
    if (potion.potionType !== potionType) continue;

    if (bestIndex === -1 || potion.healAmount > bestHealAmount) {
      bestIndex = index;
      bestHealAmount = potion.healAmount;
    }
  }

  return bestIndex;
}

/** What a cleansing potion takes away: weaker values, and damage over time from magic. */
export function findCleansableEffects(activeEffects: readonly BossActiveEffect[]) {
  return {
    statDebuffs: activeEffects.filter(
      (effect) => effect.stat !== 'potionSickness' && effect.modifier < 0 && !effect.damagePerRound,
    ),
    magicDots: activeEffects.filter(
      (effect) => effect.damagePerRound && effect.damagePerRound > 0 && effect.dotDamageType === 'magic',
    ),
  };
}

/** Whether a potion of this kind works now: not with potion sickness, and a cleansing one not without something to cleanse. */
export function canUsePotion(
  potionType: CombatPotion['potionType'],
  activeEffects: readonly BossActiveEffect[],
): boolean {
  if (activeEffects.some(({ stat }) => stat === 'potionSickness')) return false;
  if (potionType !== 'cleanse') return true;
  const { statDebuffs, magicDots } = findCleansableEffects(activeEffects);
  return statDebuffs.length > 0 || magicDots.length > 0;
}

/**
 * The potion that a move of a fight in rounds takes, or -1 if there is none or it wouldn't work. Then the other move of the
 * template's condition takes its place. Returns null for a move without a potion.
 */
export function findPotionForMove(
  { actionType, potionType = 'hp' }: ActionDefinition,
  potions: readonly CombatPotion[],
  activeEffects: readonly BossActiveEffect[],
): number | null {
  if (actionType !== 'use_potion' && actionType !== 'use_cleanse_potion' && actionType !== 'use_buff_potion') return null;
  if (!canUsePotion(potionType, activeEffects)) return -1;
  return isResourcePotionType(potionType)
    ? findStrongestResourcePotionIndex(potions, potionType)
    : potions.findIndex((potion) => potion.potionType === potionType);
}
