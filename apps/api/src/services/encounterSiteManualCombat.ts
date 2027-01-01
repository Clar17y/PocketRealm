import { prisma } from '@pocketrealm/database';
import { announceMoves } from '@pocketrealm/game-engine';
import type {
  BossActiveEffect,
  EncounterMobSnapshot,
  EncounterPlayerState,
  ExpeditionRoundLog,
  MobTelegraphEntry,
  NextRoundView,
} from '@pocketrealm/shared';
import { redis } from '../redis';
import { AppError } from '../middleware/errorHandler';
import { fetchFreshTemplateData } from './combatOrchestrationService';
import {
  getEncounterFightOutcome,
  playChosenRound,
  toInitialMobSnapshot,
  toPlayerState,
  viewNextRound,
  type RoundChoice,
  type RoundSnapshot,
} from './encounterSiteCombatCore';
import { prepareSiteFight, settleSiteFight, type SiteFight, type SiteFightEnd } from './encounterSiteFight';
import { getGameNumbers } from './gameNumbersService';
import { buildPotionPool } from './potionService';

// ---------------------------------------------------------------------------
// Fights round by round (kept in Redis between two requests)
// ---------------------------------------------------------------------------

// Rattle and Blood look for this key too, so that nobody fights twice in one room
const COMBAT_SESSION_PREFIX = 'encounter-combat:';
// TTL covers worst-case decay — 80h for 20 mobs at 0.25/hr, rounded to 3.5 days
const COMBAT_SESSION_TTL_SECONDS = 84 * 60 * 60;
const COMBAT_SESSION_UNAVAILABLE_MESSAGE = 'Combat session storage is unavailable. Try again shortly.';
const COMBAT_SESSION_UNAVAILABLE_CODE = 'COMBAT_SESSION_UNAVAILABLE';
const COMBAT_SESSION_OPERATION = Symbol('manualCombatSessionOperation');
type CombatSessionOperation = 'read' | 'write';

function combatSessionKey(playerId: string, siteId: string): string {
  return `${COMBAT_SESSION_PREFIX}${playerId}:${siteId}`;
}

type ManualCombatSessionStorageError = AppError & {
  [COMBAT_SESSION_OPERATION]: CombatSessionOperation;
};

function combatSessionUnavailableError(operation: CombatSessionOperation): AppError {
  const error = new AppError(503, COMBAT_SESSION_UNAVAILABLE_MESSAGE, COMBAT_SESSION_UNAVAILABLE_CODE);
  (error as ManualCombatSessionStorageError)[COMBAT_SESSION_OPERATION] = operation;
  return error;
}

export function isCombatSessionUnavailable(err: unknown): err is ManualCombatSessionStorageError {
  return err instanceof AppError && err.code === COMBAT_SESSION_UNAVAILABLE_CODE;
}

export function isManualCombatSessionPersistenceError(err: unknown): boolean {
  return isCombatSessionUnavailable(err) && err[COMBAT_SESSION_OPERATION] === 'write';
}

const noCombatSession = () => new AppError(400, 'No active manual combat session. Call start-room first.', 'NO_COMBAT_SESSION');

async function getCombatSession(playerId: string, siteId: string): Promise<SiteFight | null> {
  let data: string | null;
  try {
    data = await redis.get(combatSessionKey(playerId, siteId));
  } catch {
    throw combatSessionUnavailableError('read');
  }

  if (!data) return null;

  try {
    const fight = JSON.parse(data) as SiteFight;
    // Before players could pick their moves, a fight had another form. Its room begins again, and has cost nothing yet.
    return fight.rounds ? fight : null;
  } catch {
    return null;
  }
}

async function setCombatSession(playerId: string, fight: SiteFight): Promise<void> {
  let data: string;
  try {
    data = JSON.stringify(fight);
  } catch {
    throw new AppError(500, 'Manual combat session could not be serialized.', 'COMBAT_SESSION_SERIALIZATION_FAILED');
  }

  const key = combatSessionKey(playerId, fight.siteId);
  let saved: 'OK' | null;
  try {
    // A round only saves a fight that is still there. Another request can have ended it meanwhile.
    saved = fight.round > 0
      ? await redis.set(key, data, 'EX', COMBAT_SESSION_TTL_SECONDS, 'XX')
      : await redis.set(key, data, 'EX', COMBAT_SESSION_TTL_SECONDS);
  } catch {
    throw combatSessionUnavailableError('write');
  }
  if (saved === null) throw noCombatSession();
}

export async function deleteCombatSession(playerId: string, siteId: string): Promise<void> {
  try {
    await redis.del(combatSessionKey(playerId, siteId));
  } catch {
    // Best-effort
  }
}

/** Takes over the player's active template. Another one in the middle of a fight is a decision of their own. */
async function refreshTemplate(playerId: string, fight: SiteFight): Promise<void> {
  const { participant } = fight;
  const { playerTemplate, actionDefinitions } = await fetchFreshTemplateData(playerId, participant.maxHp);
  const isAnother = JSON.stringify(playerTemplate) !== JSON.stringify(participant.template);
  fight.byHand ||= fight.round > 0 && isAnother;
  fight.participant = { ...participant, template: playerTemplate, actionDefinitions };
}

/** The player's open fight in the room that is next at this site */
export async function findOpenSiteFight(playerId: string, siteId: string): Promise<SiteFight | null> {
  const fight = await getCombatSession(playerId, siteId);
  if (!fight) return null;

  const site = await prisma.encounterSite.findFirst({
    where: { id: siteId, playerId },
    select: { currentRoom: true },
  });
  // Another server has cleared its room meanwhile. At a site that is gone, the last round refuses the fight.
  if (site && site.currentRoom !== fight.currentRoom) {
    await deleteCombatSession(playerId, siteId);
    return null;
  }
  await refreshTemplate(playerId, fight);
  return fight;
}

/** A fight between two rounds, as the player sees it */
export interface SiteFightView extends NextRoundView {
  currentRoom: number;
  totalRooms: number;
  /** Those that are still standing */
  mobs: Array<Omit<EncounterMobSnapshot, 'slot'> & { activeEffects: BossActiveEffect[] }>;
  playerState: EncounterPlayerState;
  /** Number of rounds already resolved (0 = fresh start, >0 = resuming) */
  roundNumber: number;
  roundLogs: ExpeditionRoundLog[];
  /** What the monsters have announced for the next round */
  telegraphs: MobTelegraphEntry[];
}

function viewSiteFight(fight: SiteFight): SiteFightView {
  const { participant, round } = fight;
  const standing = fight.mobs.filter(({ hp }) => hp > 0);
  return {
    currentRoom: fight.currentRoom,
    totalRooms: fight.totalRooms,
    mobs: toInitialMobSnapshot(standing).map(({ slot: _slot, ...mob }, i) => ({
      ...mob,
      activeEffects: standing[i]!.activeEffects,
    })),
    playerState: toPlayerState(participant),
    roundNumber: round,
    roundLogs: fight.rounds.map(({ log }) => log),
    telegraphs: announceMoves(standing, round + 1, participant),
    ...viewNextRound(fight),
  };
}

/** Begins the next room of a site round by round, or goes on with the fight that is open there. */
export async function startManualEncounterRoom(
  playerId: string,
  siteId: string,
  username: string,
): Promise<{ view: SiteFightView } | { end: SiteFightEnd }> {
  const openFight = await findOpenSiteFight(playerId, siteId);
  if (openFight) return { view: viewSiteFight(openFight) };

  const prepared = await prepareSiteFight(playerId, siteId, username, await getGameNumbers());
  if ('end' in prepared) return prepared;

  const { fight } = prepared;
  // The player can drink without a step for it in their template
  fight.participant.availablePotions = await buildPotionPool(playerId, fight.participant.maxHp);
  await setCombatSession(playerId, fight);
  return { view: viewSiteFight(fight) };
}

export interface ManualRoundResult {
  round: RoundSnapshot;
  initialMobs: EncounterMobSnapshot[];
  byHand: boolean;
  /** While the fight goes on */
  next?: NextRoundView;
  /** Once it is over */
  end?: SiteFightEnd;
}

/**
 * Resolve one round of manual encounter site combat.
 * Persists to DB when the room is cleared or player is defeated.
 */
export async function resolveManualEncounterRound(
  playerId: string,
  siteId: string,
  choice: RoundChoice,
): Promise<ManualRoundResult> {
  const fight = await getCombatSession(playerId, siteId);
  if (!fight) {
    // Session expired or server restarted — clear stale lockout
    await prisma.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: null } }).catch(() => {});
    throw noCombatSession();
  }

  await refreshTemplate(playerId, fight);
  const round = playChosenRound(fight, choice, await getGameNumbers());
  fight.rounds.push(round);
  const { initialMobs, byHand } = fight;

  if (getEncounterFightOutcome(fight) === 'ongoing') {
    await setCombatSession(playerId, fight);
    return { round, initialMobs, byHand, next: viewNextRound(fight) };
  }

  await deleteCombatSession(playerId, siteId);
  return { round, initialMobs, byHand, end: await settleSiteFight(playerId, fight) };
}
