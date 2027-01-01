import { CRAFTING_CONSTANTS, type ItemRarity, type ItemType } from '@pocketrealm/shared';
import { clamp, randomUnit } from '../utils/math';

export interface CalculateCraftingCritInput {
  skillLevel: number;
  requiredLevel: number;
  luckStat: number;
  itemType: ItemType;
  championMultiplier?: number;
}

export interface CraftingCritRolls {
  critRoll?: number;
}

export interface CraftingCritResult {
  isCrit: boolean;
  rarity: ItemRarity;
  critChance: number;
  rareCraftChance: number;
  epicCraftChance: number;
}

export function calculateCritChance(
  skillLevel: number,
  requiredLevel: number,
  luckStat: number
): number {
  const levelDelta = skillLevel - requiredLevel;
  const luckBonus = luckStat * CRAFTING_CONSTANTS.LUCK_CRIT_BONUS_PER_POINT;
  const rawChance = CRAFTING_CONSTANTS.BASE_CRIT_CHANCE +
    levelDelta * CRAFTING_CONSTANTS.CRIT_CHANCE_PER_LEVEL +
    luckBonus;

  return clamp(
    rawChance,
    CRAFTING_CONSTANTS.MIN_CRIT_CHANCE,
    CRAFTING_CONSTANTS.MAX_CRIT_CHANCE
  );
}

export function calculateRareCraftChance(
  skillLevel: number,
  requiredLevel: number,
  luckStat: number
): number {
  const levelDelta = skillLevel - requiredLevel;
  const luckBonus = luckStat * CRAFTING_CONSTANTS.RARE_CRAFT_LUCK_BONUS_PER_POINT;
  const rawChance = CRAFTING_CONSTANTS.RARE_CRAFT_BASE_CHANCE +
    levelDelta * CRAFTING_CONSTANTS.RARE_CRAFT_CHANCE_PER_LEVEL +
    luckBonus;

  return clamp(rawChance, 0, CRAFTING_CONSTANTS.RARE_CRAFT_MAX_CHANCE);
}

export function calculateEpicCraftChance(
  skillLevel: number,
  requiredLevel: number,
  luckStat: number
): number {
  const levelDelta = skillLevel - requiredLevel;
  const luckBonus = luckStat * CRAFTING_CONSTANTS.EPIC_CRAFT_LUCK_BONUS_PER_POINT;
  const rawChance = CRAFTING_CONSTANTS.EPIC_CRAFT_BASE_CHANCE +
    levelDelta * CRAFTING_CONSTANTS.EPIC_CRAFT_CHANCE_PER_LEVEL +
    luckBonus;

  return clamp(rawChance, 0, CRAFTING_CONSTANTS.EPIC_CRAFT_MAX_CHANCE);
}

export function calculateCraftingCrit(
  input: CalculateCraftingCritInput,
  rolls?: CraftingCritRolls,
  options?: { championMultiplier?: number }
): CraftingCritResult {
  const championMultiplierValue = options?.championMultiplier ?? input.championMultiplier ?? 1;
  const championMultiplier = Number.isFinite(championMultiplierValue)
    ? Math.max(1, championMultiplierValue)
    : 1;
  const critChance = clamp(
    calculateCritChance(input.skillLevel, input.requiredLevel, input.luckStat) * championMultiplier,
    CRAFTING_CONSTANTS.MIN_CRIT_CHANCE,
    CRAFTING_CONSTANTS.MAX_CRIT_CHANCE,
  );
  const rareCraftChance = clamp(
    calculateRareCraftChance(input.skillLevel, input.requiredLevel, input.luckStat) * championMultiplier,
    0,
    CRAFTING_CONSTANTS.RARE_CRAFT_MAX_CHANCE,
  );
  const epicCraftChance = clamp(
    calculateEpicCraftChance(input.skillLevel, input.requiredLevel, input.luckStat) * championMultiplier,
    0,
    CRAFTING_CONSTANTS.EPIC_CRAFT_MAX_CHANCE,
  );
  const chances = { critChance, rareCraftChance, epicCraftChance };
  const isEquipment = input.itemType === 'weapon' || input.itemType === 'armor';
  const critRoll = randomUnit(rolls?.critRoll);
  if (!isEquipment || critRoll >= critChance) {
    return { isCrit: false, rarity: 'common', ...chances };
  }

  // Crit succeeded — determine tier (epic < rare < uncommon)
  let rarity: ItemRarity;
  if (critRoll < epicCraftChance) {
    rarity = 'epic';
  } else if (critRoll < rareCraftChance) {
    rarity = 'rare';
  } else {
    rarity = 'uncommon';
  }

  return { isCrit: true, rarity, ...chances };
}
