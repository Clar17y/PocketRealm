import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import {
  getAllActiveEvents,
  getActiveEventsForZone,
  getEventById,
} from '../services/worldEventService';
import { checkAndSpawnEvents } from '../services/eventSchedulerService';
import { asyncHandler } from '../utils/asyncHandler';
import { logger } from '../logger';
import { getIo } from '../socket';

export const worldEventsRouter = Router();

worldEventsRouter.use(authenticate);

/**
 * GET /api/v1/events
 * List all active world events after activity-triggered catch-up, and the effects that only this player has.
 */
worldEventsRouter.get('/', asyncHandler(async (req, res) => {
  await checkAndSpawnEvents(getIo()).catch((err) => {
    logger.warn({ err }, 'World events list catch-up failed');
  });
  const events = await getAllActiveEvents(req.player!.playerId);
  res.json({ events });
}));

const zoneIdSchema = z.object({ zoneId: z.guid() });

/**
 * GET /api/v1/events/zone/:zoneId
 * Active events for a specific zone, with those of this player (must be registered before /:id).
 */
worldEventsRouter.get('/zone/:zoneId', asyncHandler(async (req, res) => {
  const { zoneId } = zoneIdSchema.parse(req.params);
  const events = await getActiveEventsForZone(zoneId, req.player!.playerId);
  res.json({ events });
}));

const eventIdSchema = z.object({ id: z.guid() });

/**
 * GET /api/v1/events/:id
 * Single event detail.
 */
worldEventsRouter.get('/:id', asyncHandler(async (req, res) => {
  const { id } = eventIdSchema.parse(req.params);
  const event = await getEventById(id);
  if (!event) {
    throw new AppError(404, 'Event not found', 'NOT_FOUND');
  }
  res.json({ event });
}));
