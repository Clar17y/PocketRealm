import { STAMINA_CONSTANTS, type GameNumbers } from '@pocketrealm/shared';

export interface StaminaCalculationInput {
  meleeLevel: number;
  rangedLevel: number;
  evasionLevel: number;
  spirit: number;
}

function getAverageLevel(input: StaminaCalculationInput): number {
  return Math.floor((input.meleeLevel + input.rangedLevel + input.evasionLevel) / 3);
}

export function calculateMaxStamina(input: StaminaCalculationInput, numbers: GameNumbers): number {
  return (
    STAMINA_CONSTANTS.BASE_POOL +
    getAverageLevel(input) * STAMINA_CONSTANTS.POOL_PER_SKILL_LEVEL +
    input.spirit * numbers['CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT']
  );
}

export function calculateStaminaRegenPerSecond(input: StaminaCalculationInput): number {
  return STAMINA_CONSTANTS.PASSIVE_REGEN_PER_SECOND +
    getAverageLevel(input) * STAMINA_CONSTANTS.PASSIVE_REGEN_PER_SKILL_LEVEL;
}

export function calculateStaminaRegenPerRound(input: StaminaCalculationInput, numbers: GameNumbers): number {
  return (
    STAMINA_CONSTANTS.BASE_REGEN_PER_ROUND +
    getAverageLevel(input) * STAMINA_CONSTANTS.REGEN_PER_SKILL_LEVEL +
    input.spirit * numbers['CHARACTER_CONSTANTS.REGEN_PER_SPIRIT']
  );
}

export function calculateCurrentStamina(
  storedStamina: number,
  lastRegenAt: Date,
  maxStamina: number,
  regenPerSecond: number,
  now: Date = new Date()
): number {
  const elapsedSeconds = (now.getTime() - lastRegenAt.getTime()) / 1000;
  const regenAmount = Math.floor(elapsedSeconds * regenPerSecond);
  return Math.min(storedStamina + regenAmount, maxStamina);
}

export function calculateStaminaRestHealPerTurn(input: StaminaCalculationInput, numbers: GameNumbers): number {
  return (
    STAMINA_CONSTANTS.REST_HEAL_PER_TURN +
    getAverageLevel(input) * STAMINA_CONSTANTS.REST_HEAL_PER_SKILL_LEVEL +
    input.spirit * numbers['CHARACTER_CONSTANTS.REGEN_PER_SPIRIT']
  );
}

export function calculateStaminaRestHealing(
  currentStamina: number,
  maxStamina: number,
  turnsToSpend: number,
  healPerTurn: number,
): { turnsUsed: number; healedAmount: number; newStamina: number } {
  const needed = maxStamina - currentStamina;
  const maxHealAmount = healPerTurn * turnsToSpend;
  const actualHealAmount = Math.floor(Math.min(needed, maxHealAmount));
  const turnsUsed = Math.ceil(actualHealAmount / healPerTurn);

  return {
    turnsUsed: Math.max(turnsUsed, turnsToSpend > 0 ? 1 : 0),
    healedAmount: actualHealAmount,
    newStamina: Math.min(currentStamina + actualHealAmount, maxStamina),
  };
}
