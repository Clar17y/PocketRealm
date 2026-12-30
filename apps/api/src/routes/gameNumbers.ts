import { Router } from 'express';
import { getGameNumbers } from '../services/gameNumbersService';
import { asyncHandler } from '../utils/asyncHandler';

export const gameNumbersRouter = Router();

gameNumbersRouter.get('/', asyncHandler(async (_req, res) => {
  const { STATIC_DATA_REVISION: _revision, ...numbers } = await getGameNumbers();
  res.json({ numbers });
}));
