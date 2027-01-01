import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { requireActiveSeason } from '../middleware/seasonGuard';
import { chooseInRoadScene, getWaitingRoadScene } from '../services/roadSceneService';
import { asyncHandler } from '../utils/asyncHandler';
import { sendRouteServiceResponse } from '../utils/routeServiceResponse';

export const roadScenesRouter = Router();

roadScenesRouter.use(authenticate);

/**
 * GET /api/v1/road-scenes/current
 * The scene that waits for the player's choice, or null.
 */
roadScenesRouter.get('/current', asyncHandler(async (req, res) => {
  res.json({ scene: await getWaitingRoadScene(req.player!.playerId) });
}));

/**
 * POST /api/v1/road-scenes/choose
 * Body: { sceneKey, option }
 */
roadScenesRouter.post('/choose', requireActiveSeason, asyncHandler(async (req, res) => {
  sendRouteServiceResponse(res, await chooseInRoadScene({ body: req.body, player: req.player! }));
}));
