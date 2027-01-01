import { EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { prisma, type Prisma } from '@pocketrealm/database';
import {
  EXPEDITION_CONSTANTS, getExpeditionSetBonuses, percentOf, type ExpeditionAttemptLog, type ExpeditionData, type ExpeditionMemberData, type ExpeditionMobInfo, type ExpeditionMobState, type ExpeditionStatus, type ExpeditionRoomDefinition, type ExpeditionRoundLog, type ExpeditionTheme, type ExpeditionThemeMob, type GameNumbers } from '@pocketrealm/shared';
import { calculateMaxHp, mobToCombatantStats } from '@pocketrealm/game-engine';
import { logger } from '../logger';
import { parseJsonArray } from '../utils/jsonColumnSchemas';
import { toMobTemplate } from '../utils/routeHelpers';
import { validateEnum } from '../utils/validateEnum';
import { getPlayerProgressionState } from './attributesService';
import { getEquipmentStats, getWornSetIds } from './equipmentService';
import { getCachedExpeditionMobTemplates } from './staticDataCacheService';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const VALID_EXPEDITION_STATUSES = new Set<ExpeditionStatus>(['recruiting', 'in_progress', 'completed', 'failed']);

// ---------------------------------------------------------------------------
// Data Transformation Types
// ---------------------------------------------------------------------------

export interface GuildExpeditionRow {
  id: string;
  guildId: string;
  tier: number;
  status: string;
  currentRoom: number;
  totalRooms: number;
  roomDefinitions: unknown;
  roundNumber: number;
  roundSummaries?: unknown;
  nextRoundAt: Date | null;
  startedAt: Date;
  completedAt: Date | null;
  launchedBy: string;
  wipeCount?: number;
  expeditionAttemptLogs?: unknown;
  themeId?: string | null;
  _count?: { members: number };
}

export interface GuildExpeditionMemberRow {
  playerId: string;
  currentHp: number;
  currentStamina: number;
  currentMana: number;
  maxHp: number;
  maxStamina: number;
  maxMana: number;
  isKnockedOut: boolean;
  totalDamage: bigint;
  totalHealing: bigint;
  roomDamage: bigint;
  roomHealing: bigint;
  targetMobId: string | null;
  healTargetPlayerId?: string | null;
  activeEffects?: unknown;
  threatValue: number;
  tokensEarned: number;
  signedUpAt: Date;
  player?: { username: string };
}

// ---------------------------------------------------------------------------
// Data Transformation Functions
// ---------------------------------------------------------------------------

export function toMobInfo(mob: ExpeditionMobState): ExpeditionMobInfo {
  return {
    id: mob.id,
    name: mob.name,
    prefix: mob.prefix,
    hp: mob.hp,
    maxHp: mob.maxHp,
    activeEffects: mob.activeEffects ?? [],
  };
}

export function toExpeditionData(exp: GuildExpeditionRow): ExpeditionData {
  const rooms = parseJsonArray<ExpeditionRoomDefinition>(exp.roomDefinitions, 'roomDefinitions');
  const currentRoomDef = rooms[exp.currentRoom];
  const aliveMobs = currentRoomDef
    ? currentRoomDef.mobs.filter((m) => m.hp > 0)
    : [];

  const roundLogs = parseJsonArray<ExpeditionRoundLog>(exp.roundSummaries, 'roundSummaries');

  return {
    id: exp.id,
    guildId: exp.guildId,
    tier: exp.tier,
    status: validateEnum(exp.status, VALID_EXPEDITION_STATUSES, 'failed'),
    currentRoom: exp.currentRoom,
    totalRooms: exp.totalRooms,
    currentRoomType: currentRoomDef?.roomType ?? null,
    roundNumber: exp.roundNumber,
    nextRoundAt: exp.nextRoundAt?.toISOString() ?? null,
    startedAt: exp.startedAt.toISOString(),
    completedAt: exp.completedAt?.toISOString() ?? null,
    launchedBy: exp.launchedBy,
    wipeCount: exp.wipeCount ?? 0,
    attemptNumber: (exp.wipeCount ?? 0) + 1,
    participantCount: exp._count?.members ?? 0,
    mobsRemaining: aliveMobs.length,
    currentRoomMobs: aliveMobs.map(toMobInfo),
    roundLogs,
    attemptLogs: parseJsonArray<ExpeditionAttemptLog>(exp.expeditionAttemptLogs, 'expeditionAttemptLogs'),
    themeId: exp.themeId ?? null,
    themeName: EXPEDITION_THEMES_BY_ID.get(exp.themeId ?? '')?.name ?? null,
  };
}

export function toExpeditionMemberData(m: GuildExpeditionMemberRow): ExpeditionMemberData {
  return {
    playerId: m.playerId,
    username: m.player?.username,
    currentHp: m.currentHp,
    currentStamina: m.currentStamina,
    currentMana: m.currentMana,
    maxHp: m.maxHp,
    maxStamina: m.maxStamina,
    maxMana: m.maxMana,
    isKnockedOut: m.isKnockedOut,
    totalDamage: Number(m.totalDamage),
    totalHealing: Number(m.totalHealing),
    roomDamage: Number(m.roomDamage),
    roomHealing: Number(m.roomHealing),
    targetMobId: m.targetMobId,
    activeEffects: parseJsonArray<ExpeditionMemberData['activeEffects'][number]>(m.activeEffects, 'member.activeEffects'),
    healTargetPlayerId: m.healTargetPlayerId ?? null,
    threatValue: m.threatValue,
    tokensEarned: m.tokensEarned,
    signedUpAt: m.signedUpAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Shared Helpers
// ---------------------------------------------------------------------------

export function getRoundInterval(rooms: ExpeditionRoomDefinition[], currentRoom: number): number {
  const roomType = rooms[currentRoom]?.roomType ?? 'trash';
  return EXPEDITION_CONSTANTS.ROUND_INTERVAL_BY_ROOM_TYPE[roomType]
    ?? EXPEDITION_CONSTANTS.ROUND_INTERVAL_BY_ROOM_TYPE.trash;
}

export async function getMembers(expeditionId: string, client: Prisma.TransactionClient = prisma) {
  const members = await client.guildExpeditionMember.findMany({
    where: { expeditionId },
  });
  return members.map(m => ({
    playerId: m.playerId,
    currentHp: m.currentHp,
    currentStamina: m.currentStamina,
    currentMana: m.currentMana,
  }));
}

/** The gear, attributes, set bonuses and maximum HP that a player brings into an expedition. */
export async function getExpeditionFighter(playerId: string, numbers: GameNumbers) {
  const [equipmentStats, progression, wornSetIds] = await Promise.all([
    getEquipmentStats(playerId),
    getPlayerProgressionState(playerId),
    getWornSetIds(playerId),
  ]);
  const setBonuses = getExpeditionSetBonuses(wornSetIds, numbers);
  const maxHp = calculateMaxHp({
    characterLevel: progression.characterLevel,
    vitalityLevel: progression.attributes.vitality,
    equipmentHealthBonus: equipmentStats.health,
  }, numbers);

  return { equipmentStats, progression, setBonuses, maxHp: maxHp + percentOf(maxHp, setBonuses.maxHpPercent) };
}

/** The last step of an expedition that is over. */
export async function cleanupExpeditionBots(expeditionId: string): Promise<void> {
  await tryStep('bots', { expeditionId }, async () => {
    const botMembers = await prisma.guildExpeditionMember.findMany({
      where: { expeditionId, player: { isBot: true } },
      select: { playerId: true },
    });
    if (botMembers.length === 0) return;
    await prisma.player.deleteMany({
      where: { id: { in: botMembers.map((m) => m.playerId) } },
    });
  });
}

/**
 * Runs one step and only logs its error, so that the other steps run as well. That is for everything after an expedition
 * has moved on, because nobody can repeat it then.
 */
export async function tryStep(
  step: string,
  owner: { expeditionId: string } | { playerId: string },
  run: () => Promise<unknown>,
): Promise<void> {
  try {
    await run();
  } catch (err) {
    logger.error({ err, step, ...owner }, 'Expedition step failed');
  }
}

/**
 * The theme with the current hp and stats of its mobs. Names and actions come from the code, the numbers
 * from mob_templates: the row of the guild's season, or the permanent realm's if the season has none.
 */
export async function loadExpeditionTheme(theme: ExpeditionTheme, seasonId: string | null): Promise<ExpeditionTheme> {
  const templates = await getCachedExpeditionMobTemplates();

  const loadMob = (mob: ExpeditionThemeMob): ExpeditionThemeMob => {
    const sameName = templates.filter(t => t.name === mob.name);
    const template = sameName.find(t => t.seasonId === seasonId) ?? sameName.find(t => t.seasonId === null);
    if (!template) return mob;
    return { ...mob, mobTemplateId: template.id, hp: template.hp, stats: mobToCombatantStats(toMobTemplate(template)) };
  };

  return {
    ...theme,
    trash: theme.trash.map(loadMob),
    elites: theme.elites.map(loadMob),
    miniBoss: loadMob(theme.miniBoss),
    miniBossAdds: theme.miniBossAdds.map(loadMob),
    casterAdd: loadMob(theme.casterAdd),
    finalBoss: { ...theme.finalBoss, mob: loadMob(theme.finalBoss.mob) },
    regularAdd: loadMob(theme.regularAdd),
  };
}

export function buildUpdatedAttemptLogs(
  expedition: { roundSummaries: unknown; expeditionAttemptLogs: unknown; currentRoom: number; wipeCount: number; members?: Array<{ playerId: string; player?: { username: string }; totalDamage: bigint; totalHealing: bigint }> },
  extra?: Record<string, unknown>,
): unknown[] {
  const currentLogs = Array.isArray(expedition.roundSummaries) ? expedition.roundSummaries : [];
  const existing = Array.isArray(expedition.expeditionAttemptLogs) ? expedition.expeditionAttemptLogs : [];
  if (currentLogs.length === 0 && !extra) return existing as unknown[];

  const attemptLog: Record<string, unknown> = {
    attempt: (expedition.wipeCount ?? 0) + 1,
    roomReached: expedition.currentRoom,
    roundLogs: currentLogs,
    ...(expedition.members ? {
      participants: expedition.members.map(m => ({
        playerId: m.playerId,
        username: m.player?.username,
        totalDamage: Number(m.totalDamage),
        totalHealing: Number(m.totalHealing),
      })),
    } : {}),
    ...extra,
  };
  return [...(existing as unknown[]), attemptLog];
}

// ---------------------------------------------------------------------------
// Expedition Cooldowns
// ---------------------------------------------------------------------------

export async function setExpeditionCooldowns(expeditionId: string, tier: number): Promise<void> {
  const participants = await prisma.guildExpeditionMember.findMany({
    where: { expeditionId },
    select: { playerId: true },
  });

  if (participants.length === 0) return;

  const expiresAt = new Date(Date.now() + EXPEDITION_CONSTANTS.WEEKLY_COOLDOWN_MS);
  const playerIds = participants.map((p) => p.playerId);

  // Batch: delete existing then create fresh — single transaction, 2 queries instead of N
  await prisma.$transaction([
    prisma.expeditionCooldown.deleteMany({
      where: { playerId: { in: playerIds }, tier },
    }),
    prisma.expeditionCooldown.createMany({
      data: playerIds.map((playerId) => ({ playerId, tier, expiresAt })),
    }),
  ]);
}
