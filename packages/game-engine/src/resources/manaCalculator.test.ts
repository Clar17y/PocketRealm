import { describe, expect, it } from 'vitest';
import { MANA_CONSTANTS, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import {
  calculateMaxMana,
  calculateManaRegenPerSecond,
  calculateManaRegenPerRound,
  calculateCurrentMana,
  calculateManaRestHealing,
  calculateManaRestHealPerTurn,
} from './manaCalculator';

const WITH_SPIRIT = {
  ...ORIGINAL_GAME_NUMBERS,
  'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT': 5,
  'CHARACTER_CONSTANTS.REGEN_PER_SPIRIT': 0.3,
};

describe('calculateMaxMana', () => {
  it('returns base pool with zero magic', () => {
    expect(calculateMaxMana({ magicLevel: 0, spirit: 0 }, ORIGINAL_GAME_NUMBERS)).toBe(MANA_CONSTANTS.BASE_POOL);
  });

  it('scales with magic level', () => {
    expect(calculateMaxMana({ magicLevel: 20, spirit: 0 }, ORIGINAL_GAME_NUMBERS)).toBe(
      MANA_CONSTANTS.BASE_POOL + 20 * MANA_CONSTANTS.POOL_PER_MAGIC_LEVEL
    );
  });

  it('leaves Spirit out while it is switched off', () => {
    expect(calculateMaxMana({ magicLevel: 0, spirit: 10 }, ORIGINAL_GAME_NUMBERS)).toBe(MANA_CONSTANTS.BASE_POOL);
  });

  it('adds what Spirit gives', () => {
    expect(calculateMaxMana({ magicLevel: 10, spirit: 6 }, WITH_SPIRIT)).toBe(
      MANA_CONSTANTS.BASE_POOL + 10 * MANA_CONSTANTS.POOL_PER_MAGIC_LEVEL + 30
    );
  });
});

describe('calculateManaRegenPerSecond', () => {
  it('returns base regen at zero magic level', () => {
    expect(calculateManaRegenPerSecond(0)).toBe(
      MANA_CONSTANTS.PASSIVE_REGEN_PER_SECOND
    );
  });

  it('scales with magic level', () => {
    expect(calculateManaRegenPerSecond(20)).toBeCloseTo(
      MANA_CONSTANTS.PASSIVE_REGEN_PER_SECOND +
        20 * MANA_CONSTANTS.PASSIVE_REGEN_PER_MAGIC_LEVEL
    );
  });
});

describe('calculateManaRegenPerRound', () => {
  it('returns base regen at zero magic', () => {
    expect(calculateManaRegenPerRound({ magicLevel: 0, spirit: 0 }, ORIGINAL_GAME_NUMBERS)).toBe(
      MANA_CONSTANTS.BASE_REGEN_PER_ROUND
    );
  });

  it('scales with magic level', () => {
    expect(calculateManaRegenPerRound({ magicLevel: 20, spirit: 0 }, ORIGINAL_GAME_NUMBERS)).toBeCloseTo(
      MANA_CONSTANTS.BASE_REGEN_PER_ROUND +
        20 * MANA_CONSTANTS.REGEN_PER_MAGIC_LEVEL
    );
  });

  it('adds what Spirit gives back', () => {
    expect(calculateManaRegenPerRound({ magicLevel: 20, spirit: 10 }, WITH_SPIRIT)).toBeCloseTo(
      MANA_CONSTANTS.BASE_REGEN_PER_ROUND +
        20 * MANA_CONSTANTS.REGEN_PER_MAGIC_LEVEL +
        3
    );
  });
});

describe('calculateCurrentMana', () => {
  const baseTime = new Date('2025-01-01T00:00:00Z');

  it('adds regen over elapsed time', () => {
    const later = new Date(baseTime.getTime() + 10_000); // 10s
    // floor(10 * 0.5) = 5
    expect(calculateCurrentMana(30, baseTime, 100, 0.5, later)).toBe(35);
  });

  it('caps at maxMana', () => {
    const later = new Date(baseTime.getTime() + 100_000); // 100s
    expect(calculateCurrentMana(95, baseTime, 100, 0.5, later)).toBe(100);
  });

  it('returns stored mana when no time has passed', () => {
    expect(calculateCurrentMana(40, baseTime, 100, 0.5, baseTime)).toBe(40);
  });

  it('floors regen amount', () => {
    const later = new Date(baseTime.getTime() + 3_000); // 3s
    // floor(3 * 0.5) = 1
    expect(calculateCurrentMana(50, baseTime, 200, 0.5, later)).toBe(51);
  });

  it('handles higher regen rate', () => {
    const later = new Date(baseTime.getTime() + 5_000); // 5s
    // floor(5 * 2.0) = 10
    expect(calculateCurrentMana(50, baseTime, 200, 2.0, later)).toBe(60);
  });
});

describe('calculateManaRestHealPerTurn', () => {
  it('returns base heal at zero magic level', () => {
    expect(calculateManaRestHealPerTurn({ magicLevel: 0, spirit: 0 }, ORIGINAL_GAME_NUMBERS)).toBe(
      MANA_CONSTANTS.REST_HEAL_PER_TURN
    );
  });

  it('scales with magic level', () => {
    expect(calculateManaRestHealPerTurn({ magicLevel: 20, spirit: 0 }, ORIGINAL_GAME_NUMBERS)).toBeCloseTo(
      MANA_CONSTANTS.REST_HEAL_PER_TURN +
        20 * MANA_CONSTANTS.REST_HEAL_PER_MAGIC_LEVEL
    );
  });

  it('adds what Spirit gives back', () => {
    expect(calculateManaRestHealPerTurn({ magicLevel: 20, spirit: 10 }, WITH_SPIRIT)).toBeCloseTo(
      MANA_CONSTANTS.REST_HEAL_PER_TURN +
        20 * MANA_CONSTANTS.REST_HEAL_PER_MAGIC_LEVEL +
        3
    );
  });
});

describe('calculateManaRestHealing', () => {
  const healPerTurn = MANA_CONSTANTS.REST_HEAL_PER_TURN;

  it('heals to full when enough turns', () => {
    const result = calculateManaRestHealing(20, 50, 100, healPerTurn);
    expect(result.newMana).toBe(50);
    expect(result.healedAmount).toBe(30);
    expect(result.turnsUsed).toBe(Math.ceil(30 / healPerTurn));
  });

  it('partially heals when not enough turns', () => {
    const result = calculateManaRestHealing(20, 50, 3, healPerTurn);
    const expectedHeal = healPerTurn * 3;
    expect(result.healedAmount).toBe(Math.min(30, expectedHeal));
    expect(result.newMana).toBe(20 + result.healedAmount);
    expect(result.turnsUsed).toBe(3);
  });

  it('uses at least 1 turn if turns > 0', () => {
    const result = calculateManaRestHealing(50, 50, 10, healPerTurn);
    expect(result.turnsUsed).toBeGreaterThanOrEqual(1);
  });

  it('heals 0 when already at max', () => {
    const result = calculateManaRestHealing(50, 50, 10, healPerTurn);
    expect(result.healedAmount).toBe(0);
    expect(result.newMana).toBe(50);
  });

  it('uses 0 turns when turnsToSpend is 0', () => {
    const result = calculateManaRestHealing(20, 50, 0, healPerTurn);
    expect(result.turnsUsed).toBe(0);
    expect(result.healedAmount).toBe(0);
  });

  it('heals faster with higher heal-per-turn rate', () => {
    const scaledHealPerTurn = calculateManaRestHealPerTurn({ magicLevel: 50, spirit: 0 }, ORIGINAL_GAME_NUMBERS);
    const resultLow = calculateManaRestHealing(0, 50, 5, healPerTurn);
    const resultHigh = calculateManaRestHealing(0, 50, 5, scaledHealPerTurn);
    expect(resultHigh.healedAmount).toBeGreaterThan(resultLow.healedAmount);
  });

  it('floors fractional heal amounts', () => {
    // healPerTurn = 3.2 → 2 turns = floor(6.4) = 6
    const result = calculateManaRestHealing(20, 50, 2, 3.2);
    expect(result.healedAmount).toBe(6);
    expect(result.newMana).toBe(26);
  });
});
