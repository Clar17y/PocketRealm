import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../utils/asyncHandler';
import { getShopItems, purchaseItem } from '../services/questShopService';
import { buildStateUpdates } from '../services/stateUpdateHelpers';
import { requireActiveSeason } from '../middleware/seasonGuard';

export const shopRouter = Router();
shopRouter.use(authenticate);

// GET /api/v1/shop — list all shop items with purchase counts
shopRouter.get('/', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const result = await getShopItems(playerId);
  res.json(result);
}));

// POST /api/v1/shop/purchase/:itemId — purchase a shop item
const purchaseParamsSchema = z.object({
  itemId: z.guid(),
});

const purchaseBodySchema = z.object({
  targetZoneId: z.guid().optional(),
  targetMobTemplateId: z.guid().optional(),
  targetContractId: z.guid().optional(),
}).default({});

shopRouter.post('/purchase/:itemId', requireActiveSeason, asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const { itemId } = purchaseParamsSchema.parse(req.params);
  const body = purchaseBodySchema.parse(req.body);
  const result = await purchaseItem(playerId, itemId, body);

  // Include buff state if the purchase activated a buff
  if (result.effect?.type === 'buff') {
    const stateUpdates = await buildStateUpdates(playerId, ['buffs']);
    res.json({ ...result, stateUpdates });
    return;
  }

  res.json(result);
}));
