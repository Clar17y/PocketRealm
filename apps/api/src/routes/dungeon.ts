import { Router, type Request } from 'express';
import { z } from 'zod';
import type { DungeonBonusId, StateUpdates } from '@pocketrealm/shared';
import { isDungeonBonusId } from '@pocketrealm/game-engine';
import { authenticate } from '../middleware/auth';
import { requireActiveSeason } from '../middleware/seasonGuard';
import { asyncHandler } from '../utils/asyncHandler';
import { serializeXpGrant } from '../utils/routeHelpers';
import {
  finishDungeonFight,
  playDungeonRound,
  startDungeonFight,
  type DungeonFightReport,
  type DungeonPlayer,
} from '../services/dungeon/fight';
import { chooseDungeonBonus, enterDungeon, getDungeonOverview, leaveDungeon } from '../services/dungeon/visit';
import { buildStateUpdates, mergeLootIntoStateUpdates } from '../services/stateUpdateHelpers';

export const dungeonRouter = Router();

dungeonRouter.use(authenticate);

const roundSchema = z.object({
  action: z.string().min(1).max(64).optional(),
  targetMobSlot: z.number().int().min(0).optional(),
}).default({});

const bonusSchema = z.object({
  bonusId: z.custom<DungeonBonusId>(isDungeonBonusId, 'Unknown bonus'),
});

function toDungeonPlayer(req: Request): DungeonPlayer {
  const { playerId, username, seasonId } = req.player!;
  return { playerId, username, seasonId };
}

/** What a fight has changed outside the dungeon: XP, turns and the backpack. */
async function toFightAnswer(playerId: string, { turns, xpGrants, questProgress, items, ...result }: DungeonFightReport) {
  const { newItemIds, updatedItemIds, removedItemIds } = items;
  const stateUpdates: Partial<StateUpdates> = await buildStateUpdates(playerId, [
    ...(result.outcome === 'ongoing' ? [] : ['hp', 'resources', 'buffs', 'skills', 'characterProgression'] as const),
    ...(removedItemIds.length > 0 ? ['inventoryUsedSlots', 'materialTotals'] as const : []),
  ]);
  if (removedItemIds.length > 0) stateUpdates.inventoryRemoved = removedItemIds;
  await mergeLootIntoStateUpdates(playerId, newItemIds, updatedItemIds, stateUpdates);
  return {
    ...result,
    ...(turns ? { turns } : {}),
    ...(questProgress.length > 0 ? { questProgress } : {}),
    skillXpGrants: xpGrants.map(serializeXpGrant),
    stateUpdates,
  };
}

/** GET /api/v1/dungeon: this week's dungeon, the player's run and the ranking. */
dungeonRouter.get('/', asyncHandler(async (req, res) => {
  const { playerId, seasonId } = req.player!;
  res.json(await getDungeonOverview(playerId, seasonId));
}));

dungeonRouter.use(requireActiveSeason);

/** POST /api/v1/dungeon/enter: begin a run on the first floor. */
dungeonRouter.post('/enter', asyncHandler(async (req, res) => {
  res.json({ run: await enterDungeon(req.player!.playerId) });
}));

/** POST /api/v1/dungeon/fight: let the template play the next floor, or the rest of a fight that has begun. */
dungeonRouter.post('/fight', asyncHandler(async (req, res) => {
  const player = toDungeonPlayer(req);
  res.json(await toFightAnswer(player.playerId, await finishDungeonFight(player)));
}));

/** POST /api/v1/dungeon/start: begin the fight on the next floor, to play it round by round. */
dungeonRouter.post('/start', asyncHandler(async (req, res) => {
  res.json(await startDungeonFight(toDungeonPlayer(req)));
}));

/** POST /api/v1/dungeon/round: play one round, with the template's next move or one of the player's own. */
dungeonRouter.post('/round', asyncHandler(async (req, res) => {
  const body = roundSchema.parse(req.body);
  const player = toDungeonPlayer(req);
  res.json(await toFightAnswer(player.playerId, await playDungeonRound(player, body)));
}));

/** POST /api/v1/dungeon/bonus: take one of the three bonuses after a floor. */
dungeonRouter.post('/bonus', asyncHandler(async (req, res) => {
  const { bonusId } = bonusSchema.parse(req.body);
  res.json({ run: await chooseDungeonBonus(req.player!.playerId, bonusId) });
}));

/** POST /api/v1/dungeon/leave: end the run and take the loot home. */
dungeonRouter.post('/leave', asyncHandler(async (req, res) => {
  const { playerId } = req.player!;
  const { payout, items } = await leaveDungeon(playerId);
  const stateUpdates: Partial<StateUpdates> = {};
  await mergeLootIntoStateUpdates(playerId, items.newItemIds, items.updatedItemIds, stateUpdates);
  res.json({ payout, stateUpdates });
}));
