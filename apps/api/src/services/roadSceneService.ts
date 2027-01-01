import { z } from 'zod';
import { prisma } from '@pocketrealm/database';
import { cumulativeProbability, findPossibleRoadScenes } from '@pocketrealm/game-engine';
import {
  TUTORIAL_STEP_DONE,
  TUTORIAL_STEP_WELCOME,
  type GameNumbers,
  type RoadSceneData,
  type RoadScenePlace,
  type RoadSceneResult,
} from '@pocketrealm/shared';
import { logger } from '../logger';
import { AppError } from '../middleware/errorHandler';
import { pickWeighted } from '../utils/pickWeighted';
import { roadSceneSchema, type StoredRoadScene } from '../utils/roadSceneSchema';
import { assertCanAct, trackAchievements } from '../utils/routeHelpers';
import { routeJson, type AuthenticatedRouteServiceRequest, type RouteServiceResponse } from '../utils/routeServiceResponse';
import { lockPlayers } from '../utils/rowLocks';
import { getPlayerProgressionState } from './attributesService';
import { grantCacheLootTx } from './cacheLootService';
import { getSkillLevel } from './combatStatsService';
import { checkActivityLockout } from './expeditionLockoutService';
import { buildEncounterSiteMobs, getSiteName, pickEncounterSize, type ZoneFamilyRow } from './exploration/helpers';
import { toEncounterSiteRow } from './explorationPersistenceService';
import { spendWithTaxTx, taxInfoFromResult } from './guildTaxService';
import { getInventoryState } from './inventoryService';
import { storePendingLoot } from './pendingLootService';
import { inOneGo } from './playerActionService';
import { trackProgress } from './progressService';
import { buildStateUpdates, mergeLootIntoStateUpdates } from './stateUpdateHelpers';
import { getCachedZoneMobFamilies } from './staticDataCacheService';
import { refundPlayerTurnsTx } from './turnBankService';
import { startPersonalEventTx } from './worldEventService';
import { getExplorationPercent } from './zoneExplorationService';

const CHANCE_PER_TURN = {
  explore: 'EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN',
  travel: 'EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN',
} as const satisfies Record<RoadScenePlace, keyof GameNumbers>;

interface SceneZone {
  id: string;
  name: string;
}

/** Leaves out what this server doesn't understand, because another server can be newer. */
function readRoadScene(row: { key: string }): StoredRoadScene | null {
  const scene = roadSceneSchema.safeParse(row);
  if (scene.success) return scene.data;
  logger.warn({ sceneKey: row.key, err: scene.error }, 'This server does not understand a road scene');
  return null;
}

/** What the player sees before the choice. How an outcome is told comes only afterwards. */
function toRoadSceneData({ key, title, text, options }: StoredRoadScene, zone: SceneZone): RoadSceneData {
  return {
    key,
    title,
    text,
    zone: { id: zone.id, name: zone.name },
    options: options.map((option) => ({
      ...option,
      outcomes: option.outcomes.map(({ text: _told, ...outcome }) => outcome),
    })),
  };
}

/** The scene that waits for this player's choice. */
export async function getWaitingRoadScene(playerId: string): Promise<RoadSceneData | null> {
  const waiting = await prisma.playerRoadScene.findMany({
    where: { playerId, choice: null },
    include: { scene: true, zone: true },
    orderBy: { metAt: 'asc' },
  });
  for (const { scene: row, zone } of waiting) {
    const scene = readRoadScene(row);
    if (scene) return toRoadSceneData(scene, zone);
  }
  return null;
}

/**
 * Lets the player meet a scene at the end of an exploration or a journey, if chance has it. It waits until the player has
 * chosen or leaves the zone, and until then there is no other one. The trigger `leave_road_scene` takes it back when the
 * player leaves, whichever server moves them.
 */
export async function meetRoadScene(
  playerId: string,
  { place, zone, turns }: { place: RoadScenePlace; zone: SceneZone; turns: number },
  gameNumbers: GameNumbers,
): Promise<RoadSceneData | null> {
  const chance = cumulativeProbability(gameNumbers[CHANCE_PER_TURN[place]], turns);
  if (chance === 0 || Math.random() >= chance) return null;

  const { tutorialStep } = await prisma.player.findUniqueOrThrow({ where: { id: playerId }, select: { tutorialStep: true } });
  if (tutorialStep >= TUTORIAL_STEP_WELCOME && tutorialStep < TUTORIAL_STEP_DONE) return null;

  // A journey leaves behind what waited before, but its row is still there until the journey is saved.
  const waiting = place === 'explore' ? await getWaitingRoadScene(playerId) : null;
  if (waiting) return waiting;

  const [rows, met] = await Promise.all([
    prisma.roadScene.findMany({ orderBy: { key: 'asc' } }),
    prisma.playerRoadScene.findMany({ where: { playerId, choice: { not: null } } }),
  ]);
  const scenes = rows.map(readRoadScene).filter((scene) => scene !== null);
  const scene = pickWeighted(findPossibleRoadScenes(scenes, met, { place, zoneName: zone.name }), () => 1);
  if (!scene) return null;

  const now = new Date();
  await prisma.playerRoadScene.upsert({
    where: { playerId_sceneKey: { playerId, sceneKey: scene.key } },
    create: { playerId, sceneKey: scene.key, zoneId: zone.id, metAt: now },
    update: { zoneId: zone.id, times: { increment: 1 }, metAt: now, choice: null, chosenAt: null },
  });
  return toRoadSceneData(scene, zone);
}

const choiceSchema = z.object({
  sceneKey: z.string().max(48),
  option: z.string().max(32),
});

export async function chooseInRoadScene({ player, body }: AuthenticatedRouteServiceRequest): Promise<RouteServiceResponse<RoadSceneResult>> {
  const { sceneKey, option } = choiceSchema.parse(body);
  return inOneGo(player.playerId, () => choose(player.playerId, sceneKey, option));
}

function sceneIsOver(): AppError {
  return new AppError(409, 'This scene does not wait for you any more', 'SCENE_IS_OVER');
}

async function choose(playerId: string, sceneKey: string, optionKey: string): Promise<RouteServiceResponse<RoadSceneResult>> {
  await checkActivityLockout(playerId);
  const hpState = await assertCanAct(playerId);

  const waiting = await prisma.playerRoadScene.findUnique({
    where: { playerId_sceneKey: { playerId, sceneKey } },
    include: { scene: true, zone: true },
  });
  const scene = waiting?.choice === null ? readRoadScene(waiting.scene) : null;
  if (!waiting || !scene) throw sceneIsOver();
  const option = scene.options.find(({ key }) => key === optionKey);
  if (!option) throw new AppError(400, 'This scene has no such option', 'INVALID_OPTION');
  if (option.needs && await getSkillLevel(playerId, option.needs.skill) < option.needs.level) {
    throw new AppError(400, 'Insufficient skill level for this option', 'INSUFFICIENT_LEVEL');
  }

  const outcome = pickWeighted(option.outcomes, ({ chance }) => chance)!;
  const { zone } = waiting;
  const families = await getCachedZoneMobFamilies(zone.id) as ZoneFamilyRow[];
  const familyNamed = (name: string) => families.find(({ mobFamily }) => mobFamily.name === name);
  const campFamily = outcome.camp ? familyNamed(outcome.camp) : undefined;
  const camp = campFamily ? await findCamp(playerId, zone, campFamily) : null;
  const cacheFamily = outcome.cache ? pickWeighted(families, ({ discoveryWeight }) => discoveryWeight) : null;
  const [{ attributes }, { availableSlots }] = await Promise.all([getPlayerProgressionState(playerId), getInventoryState(playerId)]);
  const newHp = Math.round(Math.max(1, Math.min(hpState.maxHp, hpState.currentHp + (outcome.health ?? 0) * hpState.maxHp)));

  const { paid, won, cache, effect } = await prisma.$transaction(async (tx) => {
    await lockPlayers(tx, playerId);
    const now = new Date();
    const chosen = await tx.playerRoadScene.updateMany({
      where: { playerId, sceneKey, choice: null },
      data: { choice: option.key, chosenAt: now },
    });
    if (chosen.count === 0) throw sceneIsOver();

    const price = option.cost?.gold ?? 0;
    const changed = await tx.player.updateMany({
      where: { id: playerId, gold: { gte: price } },
      data: {
        gold: { increment: (outcome.gold ?? 0) - price },
        ...(outcome.health ? { currentHp: newHp, lastHpRegenAt: now } : {}),
      },
    });
    if (changed.count === 0) throw new AppError(400, 'Not enough gold', 'INSUFFICIENT_GOLD');

    const paid = await spendWithTaxTx(tx, playerId, option.cost?.turns ?? 0);
    const won = outcome.turns ? await refundPlayerTurnsTx(tx, playerId, outcome.turns) : null;
    const cache = cacheFamily && await grantCacheLootTx(tx, {
      playerId,
      zoneId: zone.id,
      mobFamilyId: cacheFamily.mobFamilyId,
      luck: attributes.luck,
      availableSlots,
    });
    if (camp) await tx.encounterSite.create({ data: camp.row });
    const { effect: promised } = outcome;
    const effect = promised && await startPersonalEventTx(tx, {
      playerId,
      zoneId: zone.id,
      source: sceneKey,
      title: promised.title,
      description: outcome.text,
      effectType: promised.type,
      effectValue: promised.value,
      targetFamily: promised.family ? familyNamed(promised.family)?.mobFamilyId ?? promised.family : null,
      targetResource: promised.resource ?? null,
    }, promised.hours);
    return { paid, won, cache, effect };
  });

  const pendingLootSessionId = cache?.overflow.length ? await storePendingLoot(playerId, cache.overflow) : null;
  const questProgress = cache ? await trackProgress(playerId, 'chest_open', 1) : [];
  if (paid.turnSpend.spent > 0) await trackAchievements(playerId, { totalTurnsSpent: paid.turnSpend.spent });
  const stateUpdates = await buildStateUpdates(playerId, ['hp', 'gold']);
  if (cache) await mergeLootIntoStateUpdates(playerId, cache.newItemIds, cache.updatedItemIds, stateUpdates);

  const { currentTurns, timeToCapMs, lastRegenAt } = won ?? paid.turnSpend;
  return routeJson({
    text: outcome.text,
    gold: outcome.gold ?? 0,
    turnsWon: won ? won.currentTurns - won.previousTurns : 0,
    health: outcome.health ? newHp - hpState.currentHp : 0,
    cache: cache ? { materials: cache.materials, soulboundItem: cache.soulboundItem } : null,
    camp: camp?.found ?? null,
    effect: effect ?? null,
    turns: { currentTurns, timeToCapMs, lastRegenAt },
    tax: taxInfoFromResult(paid.taxResult),
    ...(questProgress.length > 0 ? { questProgress } : {}),
    ...(pendingLootSessionId ? { pendingLootSessionId } : {}),
    stateUpdates,
  });
}

/** A camp as the player could have found it by exploring. */
async function findCamp(
  playerId: string,
  zone: SceneZone & { explorationTiers: unknown },
  { mobFamily, minSize, maxSize }: ZoneFamilyRow,
) {
  const { percent } = await getExplorationPercent(playerId, zone.id);
  const size = pickEncounterSize(minSize, maxSize);
  const mobs = buildEncounterSiteMobs(mobFamily, size, zone.id, percent, zone.explorationTiers as Record<string, number> | null);
  if (mobs.length === 0) return null;
  const siteName = getSiteName(mobFamily.name, size, mobFamily);
  const row = toEncounterSiteRow(playerId, zone.id, { mobFamilyId: mobFamily.id, siteName, size, mobs });
  return { row, found: { encounterSiteId: row.id, mobFamilyId: mobFamily.id, siteName, size, totalMobs: mobs.length } };
}
