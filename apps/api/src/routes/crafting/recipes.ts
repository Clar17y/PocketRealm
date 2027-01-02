import { Router } from 'express';
import { prisma } from '@pocketrealm/database';
import { asyncHandler } from '../../utils/asyncHandler';
import { listRecipes } from '../../services/crafting/recipeList';

export const recipesRouter = Router();

/**
 * GET /api/v1/crafting/recipes
 * List recipes visible to the player (based on skill level).
 */
recipesRouter.get('/', asyncHandler(async (req, res) => {
  const playerId = req.player!.playerId;
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: { currentZoneId: true },
  });
  res.json(await listRecipes(playerId, player?.currentZoneId ?? null));
}));
