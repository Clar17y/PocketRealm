import { Router } from 'express';
import { z } from 'zod';
import { EXPEDITION_CONSTANTS } from '@pocketrealm/shared';
import { authenticate } from '../middleware/auth';
import { requireActiveSeason } from '../middleware/seasonGuard';
import {
  abandonCompanionRaid,
  fightCompanionRaid,
  getCompanionRaids,
  startCompanionRaid,
} from '../services/companionRaidService';
import { asyncHandler } from '../utils/asyncHandler';

/** Raids that one player fights with hired companions. Those of a guild are in `expedition.ts`. */
export const raidsRouter = Router();
raidsRouter.use(authenticate);

// GET /
raidsRouter.get('/', asyncHandler(async (req, res) => {
  res.json(await getCompanionRaids(req.player!.playerId));
}));

// POST /
const startSchema = z.object({
  themeId: z.string(),
  companionIds: z.array(z.string())
    .max(EXPEDITION_CONSTANTS.MAX_COMPANIONS)
    .refine((ids) => new Set(ids).size === ids.length, 'A companion can only join once'),
});

raidsRouter.post('/', requireActiveSeason, asyncHandler(async (req, res) => {
  const { themeId, companionIds } = startSchema.parse(req.body);
  res.status(201).json(await startCompanionRaid(req.player!.playerId, themeId, companionIds));
}));

// POST /fight
const fightSchema = z.object({
  mode: z.enum(['round', 'room']),
  id: z.string(),
  attempt: z.number().int(),
  currentRoom: z.number().int(),
  roundNumber: z.number().int(),
  targetMobId: z.string().optional(),
  healTargetId: z.string().optional(),
});

raidsRouter.post('/fight', requireActiveSeason, asyncHandler(async (req, res) => {
  res.json(await fightCompanionRaid(req.player!.playerId, fightSchema.parse(req.body)));
}));

// POST /abandon
const abandonSchema = z.object({ id: z.string() });

raidsRouter.post('/abandon', requireActiveSeason, asyncHandler(async (req, res) => {
  await abandonCompanionRaid(req.player!.playerId, abandonSchema.parse(req.body).id);
  res.json({ success: true });
}));
