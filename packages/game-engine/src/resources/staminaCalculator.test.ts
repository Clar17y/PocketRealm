import { describe, expect, it } from 'vitest';
import { ORIGINAL_GAME_NUMBERS, STAMINA_CONSTANTS } from '@pocketrealm/shared';
import {
  calculateMaxStamina,
  calculateStaminaRegenPerSecond,
  calculateStaminaRegenPerRound,
  calculateCurrentStamina,
  calculateStaminaRestHealing,
  calculateStaminaRestHealPerTurn,
} from './staminaCalculator';

const WITH_SPIRIT = {
  ...ORIGINAL_GAME_NUMBERS,
  'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT': 5,
  'CHARACTER_CONSTANTS.REGEN_PER_SPIRIT': 0.3,
};

function levels(meleeLevel: number, rangedLevel: number, evasionLevel: number, spirit = 0) {
  return { meleeLevel, rangedLevel, evasionLevel, spirit };
}

describe('calculateMaxStamina', () => {
  it('returns base pool with zero levels', () => {
    expect(calculateMaxStamina(levels(0, 0, 0), ORIGINAL_GAME_NUMBERS)).toBe(STAMINA_CONSTANTS.BASE_POOL);
  });

  it('scales with average skill level', () => {
    // avg of (30, 30, 30) = 30
    expect(calculateMaxStamina(levels(30, 30, 30), ORIGINAL_GAME_NUMBERS)).toBe(
      STAMINA_CONSTANTS.BASE_POOL + 30 * STAMINA_CONSTANTS.POOL_PER_SKILL_LEVEL
    );
  });

  it('floors the average skill level', () => {
    // avg of (10, 11, 12) = floor(33/3) = 11
    expect(calculateMaxStamina(levels(10, 11, 12), ORIGINAL_GAME_NUMBERS)).toBe(
      STAMINA_CONSTANTS.BASE_POOL + 11 * STAMINA_CONSTANTS.POOL_PER_SKILL_LEVEL
    );
  });

  it('leaves Spirit out while it is switched off', () => {
    expect(calculateMaxStamina(levels(0, 0, 0, 10), ORIGINAL_GAME_NUMBERS)).toBe(STAMINA_CONSTANTS.BASE_POOL);
  });

  it('adds what Spirit gives', () => {
    // avg of (12, 12, 12) = 12
    expect(calculateMaxStamina(levels(12, 12, 12, 6), WITH_SPIRIT)).toBe(
      STAMINA_CONSTANTS.BASE_POOL +
        12 * STAMINA_CONSTANTS.POOL_PER_SKILL_LEVEL +
        30
    );
  });
});

describe('calculateStaminaRegenPerSecond', () => {
  it('returns base regen at zero skill levels', () => {
    expect(calculateStaminaRegenPerSecond(levels(0, 0, 0))).toBe(
      STAMINA_CONSTANTS.PASSIVE_REGEN_PER_SECOND
    );
  });

  it('scales with average skill level', () => {
    // avg of (30, 30, 30) = 30
    expect(calculateStaminaRegenPerSecond(levels(30, 30, 30))).toBeCloseTo(
      STAMINA_CONSTANTS.PASSIVE_REGEN_PER_SECOND +
        30 * STAMINA_CONSTANTS.PASSIVE_REGEN_PER_SKILL_LEVEL
    );
  });
});

describe('calculateStaminaRegenPerRound', () => {
  it('returns base regen at zero levels', () => {
    expect(calculateStaminaRegenPerRound(levels(0, 0, 0), ORIGINAL_GAME_NUMBERS)).toBe(
      STAMINA_CONSTANTS.BASE_REGEN_PER_ROUND
    );
  });

  it('scales with average skill level', () => {
    // avg of (15, 15, 15) = 15
    expect(calculateStaminaRegenPerRound(levels(15, 15, 15), ORIGINAL_GAME_NUMBERS)).toBeCloseTo(
      STAMINA_CONSTANTS.BASE_REGEN_PER_ROUND +
        15 * STAMINA_CONSTANTS.REGEN_PER_SKILL_LEVEL
    );
  });

  it('floors the average skill level', () => {
    // avg of (10, 11, 12) = floor(33/3) = 11
    expect(calculateStaminaRegenPerRound(levels(10, 11, 12), ORIGINAL_GAME_NUMBERS)).toBeCloseTo(
      STAMINA_CONSTANTS.BASE_REGEN_PER_ROUND +
        11 * STAMINA_CONSTANTS.REGEN_PER_SKILL_LEVEL
    );
  });

  it('adds what Spirit gives back', () => {
    expect(calculateStaminaRegenPerRound(levels(15, 15, 15, 10), WITH_SPIRIT)).toBeCloseTo(
      STAMINA_CONSTANTS.BASE_REGEN_PER_ROUND +
        15 * STAMINA_CONSTANTS.REGEN_PER_SKILL_LEVEL +
        3
    );
  });
});

describe('calculateCurrentStamina', () => {
  const baseTime = new Date('2025-01-01T00:00:00Z');

  it('adds regen over elapsed time', () => {
    const later = new Date(baseTime.getTime() + 10_000); // 10s
    // floor(10 * 1.0) = 10
    expect(calculateCurrentStamina(50, baseTime, 200, 1.0, later)).toBe(60);
  });

  it('caps at maxStamina', () => {
    const later = new Date(baseTime.getTime() + 100_000); // 100s
    expect(calculateCurrentStamina(95, baseTime, 100, 1.0, later)).toBe(100);
  });

  it('returns stored stamina when no time has passed', () => {
    expect(calculateCurrentStamina(75, baseTime, 100, 1.0, baseTime)).toBe(75);
  });

  it('floors regen amount', () => {
    const later = new Date(baseTime.getTime() + 1_500); // 1.5s
    // floor(1.5 * 1.0) = 1
    expect(calculateCurrentStamina(50, baseTime, 200, 1.0, later)).toBe(51);
  });

  it('handles fractional regen rate', () => {
    const later = new Date(baseTime.getTime() + 5_000); // 5s
    // floor(5 * 0.5) = 2
    expect(calculateCurrentStamina(50, baseTime, 200, 0.5, later)).toBe(52);
  });
});

describe('calculateStaminaRestHealPerTurn', () => {
  it('returns base heal at zero skill levels', () => {
    expect(calculateStaminaRestHealPerTurn(levels(0, 0, 0), ORIGINAL_GAME_NUMBERS)).toBe(
      STAMINA_CONSTANTS.REST_HEAL_PER_TURN
    );
  });

  it('scales with average skill level', () => {
    // avg of (30, 30, 30) = 30
    expect(calculateStaminaRestHealPerTurn(levels(30, 30, 30), ORIGINAL_GAME_NUMBERS)).toBeCloseTo(
      STAMINA_CONSTANTS.REST_HEAL_PER_TURN +
        30 * STAMINA_CONSTANTS.REST_HEAL_PER_SKILL_LEVEL
    );
  });

  it('adds what Spirit gives back', () => {
    expect(calculateStaminaRestHealPerTurn(levels(30, 30, 30, 10), WITH_SPIRIT)).toBeCloseTo(
      STAMINA_CONSTANTS.REST_HEAL_PER_TURN +
        30 * STAMINA_CONSTANTS.REST_HEAL_PER_SKILL_LEVEL +
        3
    );
  });
});

describe('calculateStaminaRestHealing', () => {
  const healPerTurn = STAMINA_CONSTANTS.REST_HEAL_PER_TURN;

  it('heals to full when enough turns', () => {
    const result = calculateStaminaRestHealing(50, 100, 100, healPerTurn);
    expect(result.newStamina).toBe(100);
    expect(result.healedAmount).toBe(50);
    expect(result.turnsUsed).toBe(Math.ceil(50 / healPerTurn));
  });

  it('partially heals when not enough turns', () => {
    const result = calculateStaminaRestHealing(50, 100, 5, healPerTurn);
    const expectedHeal = healPerTurn * 5;
    expect(result.healedAmount).toBe(Math.min(50, expectedHeal));
    expect(result.newStamina).toBe(50 + result.healedAmount);
    expect(result.turnsUsed).toBe(5);
  });

  it('uses at least 1 turn if turns > 0', () => {
    const result = calculateStaminaRestHealing(100, 100, 10, healPerTurn);
    expect(result.turnsUsed).toBeGreaterThanOrEqual(1);
  });

  it('heals 0 when already at max', () => {
    const result = calculateStaminaRestHealing(100, 100, 10, healPerTurn);
    expect(result.healedAmount).toBe(0);
    expect(result.newStamina).toBe(100);
  });

  it('uses 0 turns when turnsToSpend is 0', () => {
    const result = calculateStaminaRestHealing(50, 100, 0, healPerTurn);
    expect(result.turnsUsed).toBe(0);
    expect(result.healedAmount).toBe(0);
  });

  it('heals faster with higher heal-per-turn rate', () => {
    const scaledHealPerTurn = calculateStaminaRestHealPerTurn(levels(50, 50, 50), ORIGINAL_GAME_NUMBERS);
    const resultLow = calculateStaminaRestHealing(0, 100, 10, healPerTurn);
    const resultHigh = calculateStaminaRestHealing(0, 100, 10, scaledHealPerTurn);
    expect(resultHigh.healedAmount).toBeGreaterThan(resultLow.healedAmount);
  });

  it('floors fractional heal amounts', () => {
    // healPerTurn = 5.3 → 2 turns = floor(10.6) = 10
    const result = calculateStaminaRestHealing(50, 100, 2, 5.3);
    expect(result.healedAmount).toBe(10);
    expect(result.newStamina).toBe(60);
  });
});
