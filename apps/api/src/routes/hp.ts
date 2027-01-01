import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { getGameNumbers } from '../services/gameNumbersService';
import { getHpState, rest, recover } from '../services/hpService';
import { getTurnState } from '../services/turnBankService';
import { calculateHealPerTurn, calculateRecoveryExitHp } from '@pocketrealm/game-engine';
import { getPlayerProgressionState } from '../services/attributesService';
import { asyncHandler } from '../utils/asyncHandler';
import { getPlayerTaxRate, calculateEffectiveTurns, taxInfoFromResult } from '../services/guildTaxService';
import { createActivityLog } from '../services/activityLogService';
import { buildStateUpdates } from '../services/stateUpdateHelpers';
import { requireActiveSeason } from '../middleware/seasonGuard';

export const hpRouter = Router();

hpRouter.use(authenticate);

/**
 * GET /api/v1/hp
 * Get current HP state including regen info
 */
hpRouter.get('/', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const hpState = await getHpState(playerId);
  res.json(hpState);
}));

const restSchema = z.object({
  turns: z.number().int().positive(),
});

/**
 * POST /api/v1/hp/rest
 * Spend turns to restore HP
 */
hpRouter.post('/rest', requireActiveSeason, asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const body = restSchema.parse(req.body);

  const { taxResult, ...result } = await rest(playerId, body.turns);
  const [turns, stateUpdates] = await Promise.all([
    getTurnState(playerId),
    buildStateUpdates(playerId, ['hp', 'resources']),
  ]);

  // Log the activity
  await createActivityLog({
    playerId,
    activityType: 'rest',
    turnsSpent: taxResult.preTaxAmount,
    result: {
      previousHp: result.previousHp,
      healedAmount: result.healedAmount,
      currentHp: result.currentHp,
      maxHp: result.maxHp,
    },
  });

  res.json({
    ...result,
    turns,
    tax: taxInfoFromResult(taxResult),
    stateUpdates,
  });
}));

/**
 * POST /api/v1/hp/recover
 * Spend recovery turns to exit knockout state
 */
hpRouter.post('/recover', requireActiveSeason, asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;

  const result = await recover(playerId);
  const [turns, stateUpdates] = await Promise.all([
    getTurnState(playerId),
    buildStateUpdates(playerId, ['hp', 'resources']),
  ]);

  // Log the activity
  await createActivityLog({
    playerId,
    activityType: 'recovery',
    turnsSpent: result.turnsSpent,
    result: {
      previousState: result.previousState,
      currentHp: result.currentHp,
      maxHp: result.maxHp,
    },
  });

  res.json({
    ...result,
    turns,
    stateUpdates,
  });
}));

const estimateSchema = z.object({
  turns: z.coerce.number().int().positive(),
});

/**
 * GET /api/v1/hp/rest/estimate?turns=100
 * Preview how much HP would be restored
 */
hpRouter.get('/rest/estimate', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const query = estimateSchema.parse(req.query);

  const hpState = await getHpState(playerId);

  if (hpState.isRecovering) {
    res.json({
      isRecovering: true,
      recoveryCost: hpState.recoveryCost,
      recoveryExitHp: calculateRecoveryExitHp(hpState.maxHp),
    });
    return;
  }

  const progression = await getPlayerProgressionState(playerId);
  const vitalityLevel = progression.attributes.vitality;
  const { taxRate } = await getPlayerTaxRate(playerId);

  const effectiveTurns = calculateEffectiveTurns(query.turns, taxRate);

  const healPerTurn = calculateHealPerTurn(vitalityLevel, hpState.maxHp, await getGameNumbers());
  const hpNeeded = hpState.maxHp - hpState.currentHp;
  const maxHealAmount = healPerTurn * effectiveTurns;
  const actualHealAmount = Math.min(hpNeeded, maxHealAmount);
  const turnsNeeded = Math.ceil(actualHealAmount / healPerTurn);

  res.json({
    isRecovering: false,
    currentHp: hpState.currentHp,
    maxHp: hpState.maxHp,
    healPerTurn,
    turnsRequested: query.turns,
    effectiveTurns,
    turnsNeeded: Math.min(turnsNeeded, effectiveTurns),
    healAmount: actualHealAmount,
    resultingHp: Math.min(hpState.currentHp + actualHealAmount, hpState.maxHp),
    taxRate,
  });
}));
