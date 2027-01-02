import { Router } from 'express';
import { createEndpointLimiter } from '../../middleware/rateLimiter';
import { requireActiveSeason } from '../../middleware/seasonGuard';
import { orderCraft } from '../../services/crafting/orderRouteService';
import { asyncHandler } from '../../utils/asyncHandler';
import { sendRouteServiceResponse } from '../../utils/routeServiceResponse';

export const orderRouter = Router();

orderRouter.use(createEndpointLimiter('crafting', 60_000, 20));
orderRouter.use(requireActiveSeason);

/**
 * POST /api/v1/crafting/order
 * Craft and forge until the wanted pieces of a rarity are done.
 */
orderRouter.post('/', asyncHandler(async (req, res) => {
  sendRouteServiceResponse(res, await orderCraft({ body: req.body, player: req.player! }));
}));
