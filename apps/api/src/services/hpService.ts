import { prisma } from '@pocketrealm/database';
import {
  calculateMaxHp,
  calculateRegenPerSecond,
  calculateCurrentHp,
  calculateHealPerTurn,
  calculateRestHealing,
  calculateRecoveryCost,
  calculateRecoveryExitHp,
  calculateStaminaRestHealing,
  calculateManaRestHealing,
  type HpCalculationInput,
} from '@pocketrealm/game-engine';
import type { HpState, RestResult, RecoveryResult } from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { getEquipmentStats } from './equipmentService';
import { getGameNumbers } from './gameNumbersService';
import { getResourceState } from './resourceService';
import { spendPlayerTurnsTx } from './turnBankService';
import { applyGuildTaxTx, getPlayerTaxRateTx, calculateInflatedCost, calculateEffectiveTurns, type TaxResult } from './guildTaxService';
import { normalizePlayerAttributes } from './attributesService';

type HealthLevels = Pick<HpCalculationInput, 'characterLevel' | 'vitalityLevel'>;

function readHealthLevels(player: { characterLevel: number; attributes: unknown }): HealthLevels {
  return {
    characterLevel: player.characterLevel,
    vitalityLevel: normalizePlayerAttributes(player.attributes).vitality,
  };
}

async function getHealthLevels(playerId: string): Promise<HealthLevels> {
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: { characterLevel: true, attributes: true },
  });
  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }
  return readHealthLevels(player);
}

export async function getHpState(
  playerId: string,
  now: Date = new Date()
): Promise<HpState> {
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: {
      currentHp: true,
      lastHpRegenAt: true,
      isRecovering: true,
      recoveryCost: true,
    },
  });

  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  const healthLevels = await getHealthLevels(playerId);
  const equipmentStats = await getEquipmentStats(playerId);
  const numbers = await getGameNumbers();

  const maxHp = calculateMaxHp({ ...healthLevels, equipmentHealthBonus: equipmentStats.health }, numbers);

  const regenPerSecond = calculateRegenPerSecond(healthLevels.vitalityLevel, maxHp, numbers);

  const currentHp = calculateCurrentHp(
    player.currentHp,
    player.lastHpRegenAt,
    maxHp,
    regenPerSecond,
    player.isRecovering,
    now
  );

  return {
    currentHp,
    maxHp,
    regenPerSecond,
    lastHpRegenAt: player.lastHpRegenAt.toISOString(),
    isRecovering: player.isRecovering,
    recoveryCost: player.recoveryCost,
  };
}

export async function rest(
  playerId: string,
  turnsToSpend: number,
  now: Date = new Date()
): Promise<RestResult & { taxResult: TaxResult }> {
  if (!Number.isInteger(turnsToSpend) || turnsToSpend <= 0) {
    throw new AppError(400, 'Turns must be a positive integer', 'INVALID_TURNS');
  }

  // Single query for all needed player fields (HP + attributes + stamina/mana)
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: {
      currentHp: true,
      lastHpRegenAt: true,
      isRecovering: true,
      recoveryCost: true,
      characterLevel: true,
      attributes: true,
      currentStamina: true,
      lastStaminaRegenAt: true,
      currentMana: true,
      lastManaRegenAt: true,
    },
  });

  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  if (player.isRecovering) {
    throw new AppError(400, 'Cannot rest while recovering. Spend recovery turns first.', 'IS_RECOVERING');
  }

  const healthLevels = readHealthLevels(player);

  // Parallelize independent lookups
  const [equipmentStats, resourceState, numbers] = await Promise.all([
    getEquipmentStats(playerId),
    getResourceState(playerId, now),
    getGameNumbers(),
  ]);

  const maxHp = calculateMaxHp({ ...healthLevels, equipmentHealthBonus: equipmentStats.health }, numbers);

  const regenPerSecond = calculateRegenPerSecond(healthLevels.vitalityLevel, maxHp, numbers);
  const currentHp = calculateCurrentHp(
    player.currentHp,
    player.lastHpRegenAt,
    maxHp,
    regenPerSecond,
    false,
    now
  );

  const hpFull = currentHp >= maxHp;
  const staminaFull = resourceState.stamina.current >= resourceState.stamina.max;
  const manaFull = resourceState.mana.current >= resourceState.mana.max;

  if (hpFull && staminaFull && manaFull) {
    throw new AppError(400, 'Already fully rested', 'FULLY_RESTED');
  }

  const healPerTurn = calculateHealPerTurn(healthLevels.vitalityLevel, maxHp, numbers);

  // Spend turns, apply tax, and update all resources atomically.
  const { healing, taxResult } = await prisma.$transaction(async (tx) => {
    const { taxRate } = await getPlayerTaxRateTx(tx, playerId);
    const effectiveTurns = calculateEffectiveTurns(turnsToSpend, taxRate);

    // Calculate healing for all three resources using the same effective turns
    const innerHealing = hpFull
      ? { turnsUsed: 0, healedAmount: 0, newHp: currentHp }
      : calculateRestHealing(currentHp, maxHp, healPerTurn, effectiveTurns);

    const innerStamina = staminaFull
      ? { turnsUsed: 0, healedAmount: 0, newStamina: resourceState.stamina.current }
      : calculateStaminaRestHealing(
          resourceState.stamina.current,
          resourceState.stamina.max,
          effectiveTurns,
          resourceState.stamina.restHealPerTurn,
        );

    const innerMana = manaFull
      ? { turnsUsed: 0, healedAmount: 0, newMana: resourceState.mana.current }
      : calculateManaRestHealing(
          resourceState.mana.current,
          resourceState.mana.max,
          effectiveTurns,
          resourceState.mana.restHealPerTurn,
        );

    // Turn cost is the resource that needed the most rest time
    const maxTurnsUsed = Math.max(
      innerHealing.turnsUsed,
      innerStamina.turnsUsed,
      innerMana.turnsUsed,
    );
    const actualTurnsToDeduct = calculateInflatedCost(maxTurnsUsed, taxRate);

    await spendPlayerTurnsTx(tx, playerId, actualTurnsToDeduct, now);
    const tax = await applyGuildTaxTx(tx, playerId, actualTurnsToDeduct);

    const updated = await tx.player.updateMany({
      where: {
        id: playerId,
        currentHp: player.currentHp,
        lastHpRegenAt: player.lastHpRegenAt,
        isRecovering: false,
        currentStamina: player.currentStamina,
        lastStaminaRegenAt: player.lastStaminaRegenAt,
        currentMana: player.currentMana,
        lastManaRegenAt: player.lastManaRegenAt,
      },
      data: {
        currentHp: innerHealing.newHp,
        lastHpRegenAt: now,
        currentStamina: innerStamina.newStamina,
        lastStaminaRegenAt: now,
        currentMana: innerMana.newMana,
        lastManaRegenAt: now,
      },
    });

    if (updated.count !== 1) {
      throw new AppError(409, 'HP state changed; try again', 'HP_STATE_CHANGED');
    }

    return { healing: innerHealing, taxResult: tax };
  });

  return {
    previousHp: currentHp,
    healedAmount: healing.healedAmount,
    currentHp: healing.newHp,
    maxHp,
    turnsSpent: taxResult.preTaxAmount,
    taxResult,
  };
}

export async function recover(
  playerId: string,
  now: Date = new Date()
): Promise<RecoveryResult> {
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: {
      isRecovering: true,
      recoveryCost: true,
    },
  });

  if (!player) {
    throw new AppError(404, 'Player not found', 'NOT_FOUND');
  }

  if (!player.isRecovering) {
    throw new AppError(400, 'Not in recovering state', 'NOT_RECOVERING');
  }

  const recoveryCost = player.recoveryCost ?? 0;

  const healthLevels = await getHealthLevels(playerId);
  const equipmentStats = await getEquipmentStats(playerId);

  const maxHp = calculateMaxHp(
    { ...healthLevels, equipmentHealthBonus: equipmentStats.health },
    await getGameNumbers(),
  );

  const exitHp = calculateRecoveryExitHp(maxHp);

  // Spend turns and exit recovering state atomically.
  await prisma.$transaction(async (tx) => {
    await spendPlayerTurnsTx(tx, playerId, recoveryCost, now);

    const updated = await tx.player.updateMany({
      where: {
        id: playerId,
        isRecovering: true,
        recoveryCost: player.recoveryCost,
      },
      data: {
        currentHp: exitHp,
        lastHpRegenAt: now,
        isRecovering: false,
        recoveryCost: null,
      },
    });

    if (updated.count !== 1) {
      throw new AppError(409, 'Recovery state changed; try again', 'RECOVERY_STATE_CHANGED');
    }
  });

  return {
    previousState: 'recovering',
    currentHp: exitHp,
    maxHp,
    turnsSpent: recoveryCost,
  };
}

export async function setHp(
  playerId: string,
  newHp: number,
  now: Date = new Date()
): Promise<void> {
  await prisma.player.update({
    where: { id: playerId },
    data: {
      currentHp: Math.max(0, newHp),
      lastHpRegenAt: now,
    },
  });
}

export async function enterRecoveringState(
  playerId: string,
  maxHp: number,
  now: Date = new Date()
): Promise<void> {
  const recoveryCost = calculateRecoveryCost(maxHp);

  await prisma.player.update({
    where: { id: playerId },
    data: {
      currentHp: 0,
      lastHpRegenAt: now,
      isRecovering: true,
      recoveryCost,
    },
  });
}
