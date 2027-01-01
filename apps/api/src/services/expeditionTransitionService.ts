import { EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { Prisma, prisma, type GuildExpedition } from '@pocketrealm/database';
import { logger } from '../logger';
import {
  EXPEDITION_CONSTANTS, type ExpeditionRoomDefinition } from '@pocketrealm/shared';
import { generateExpeditionRooms } from '@pocketrealm/game-engine';
import { awardRoomTokens, awardCompletionBonus, distributeRoomLoot } from './expeditionLootService';
import type { ExpeditionContributor } from './expeditionLootService';
import { AppError } from '../middleware/errorHandler';
import { addGuildLog } from './guildService';
import { notifyPlayer } from './playerNotifier';
import { clearRoomSnapshots } from './expeditionCombatCache';
import { parseJsonArray } from '../utils/jsonColumnSchemas';
import { getIo } from '../socket';
import {
  getRoundInterval,
  getMembers,
  cleanupExpeditionBots,
  loadExpeditionTheme,
  buildUpdatedAttemptLogs,
  setExpeditionCooldowns,
  tryStep,
} from './expeditionHelpers';
import { roundTimerRegistry } from './roundTimerRegistry';

type ExpeditionWithMembers = Prisma.GuildExpeditionGetPayload<{ include: { members: true } }>;

/** The attempt, the room and the round that a request has seen. It can't change anything once the expedition has moved on. */
export type SeenExpedition = Pick<GuildExpedition, 'id' | 'wipeCount' | 'currentRoom' | 'roundNumber'>;

/** Returns false if somebody else has just fought a round, or ended the room, the attempt or the expedition. */
export async function updateActiveExpedition(
  client: Prisma.TransactionClient,
  { id, wipeCount, currentRoom, roundNumber }: SeenExpedition,
  data: Prisma.GuildExpeditionUpdateManyMutationInput,
  nextRoundAt?: Date | { not: null },
): Promise<boolean> {
  const { count } = await client.guildExpedition.updateMany({
    where: { id, wipeCount, currentRoom, roundNumber, status: 'in_progress', ...(nextRoundAt && { nextRoundAt }) },
    data,
  });
  return count > 0;
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

/**
 * Begins the first room of a recruiting expedition. The timer passes the present time, so that it can't start one that
 * recruits again after a wipe. Returns false if somebody else was faster.
 */
export async function startExpedition(
  expedition: { id: string; roomDefinitions: unknown },
  dueAt?: Date,
): Promise<boolean> {
  const rooms = parseJsonArray<ExpeditionRoomDefinition>(expedition.roomDefinitions, 'roomDefinitions');
  const snapshot = {
    mobs: rooms[0]?.mobs ?? [],
    members: await getMembers(expedition.id),
  };
  const nextRoundAt = new Date(Date.now() + getRoundInterval(rooms, 0));

  const { count } = await prisma.guildExpedition.updateMany({
    where: { id: expedition.id, status: 'recruiting', ...(dueAt && { nextRoundAt: { lte: dueAt } }) },
    data: {
      status: 'in_progress',
      roomStartSnapshot: JSON.parse(JSON.stringify(snapshot)),
      nextRoundAt,
    },
  });
  if (count === 0) return false;

  roundTimerRegistry.schedule('guildExpedition', expedition.id, nextRoundAt, getIo);
  return true;
}

// ---------------------------------------------------------------------------
// Handle Room Cleared
// ---------------------------------------------------------------------------

/** Tokens, loot and guild XP for the room in which the expedition was when it was read. */
async function rewardRoom(expedition: ExpeditionWithMembers): Promise<void> {
  const expeditionId = expedition.id;

  // Clear combat snapshots for the completed room
  await clearRoomSnapshots(expeditionId, expedition.currentRoom);

  const rooms = parseJsonArray<ExpeditionRoomDefinition>(expedition.roomDefinitions, 'roomDefinitions');
  const currentRoomDef = rooms[expedition.currentRoom];
  const roomType = currentRoomDef?.roomType ?? 'trash';

  // Award per-room tokens to all members (flat, not contribution-weighted)
  await tryStep('tokens', { expeditionId }, () => (
    awardRoomTokens(expedition.members, roomType, expedition.tier, expeditionId)
  ));

  // Distribute item loot weighted by contribution
  const contributors: ExpeditionContributor[] = expedition.members.map(m => ({
    playerId: m.playerId,
    roomDamage: Number(m.roomDamage),
    roomHealing: Number(m.roomHealing),
  }));
  const mobTemplateIds = currentRoomDef
    ? currentRoomDef.mobs.map(m => m.mobTemplateId)
    : [];
  await distributeRoomLoot(contributors, roomType, expedition.tier, mobTemplateIds);

  // Award guild XP
  await tryStep('guild XP', { expeditionId }, () => prisma.guild.update({
    where: { id: expedition.guildId },
    data: { xp: { increment: EXPEDITION_CONSTANTS.GUILD_XP_PER_ROOM } },
  }));
}

/**
 * Leaves the cleared room first and rewards it afterwards. Whoever looks at the expedition in between finds no mob left
 * and comes here too, but only one of them can leave the room, so nobody is paid twice.
 */
export async function handleRoomCleared(seen: SeenExpedition): Promise<void> {
  const expeditionId = seen.id;
  const expedition = await prisma.guildExpedition.findUnique({
    where: { id: expeditionId },
    include: { members: true },
  });
  if (!expedition) return;

  // Check if last room
  if (seen.currentRoom >= expedition.totalRooms - 1) {
    await completeExpedition(seen);
    return;
  }

  const rooms = parseJsonArray<ExpeditionRoomDefinition>(expedition.roomDefinitions, 'roomDefinitions');
  const nextRoom = seen.currentRoom + 1;
  const nextRoundAt = new Date(Date.now() + EXPEDITION_CONSTANTS.REST_DURATION_MS);

  const isFirst = await prisma.$transaction(async (tx) => {
    // Enter rest phase: advance room, reset room-level tracking + KO flags + threat
    const next = { currentRoom: nextRoom, roundNumber: 0, nextRoundAt };
    if (!(await updateActiveExpedition(tx, seen, next))) return false;

    await tx.guildExpeditionMember.updateMany({
      where: { expeditionId },
      data: { roomDamage: 0, roomHealing: 0, isKnockedOut: false, threatValue: 0, targetMobId: null, activeEffects: [] },
    });

    // Apply rest regen to all members using stored max stats (no N+1 queries)
    const members = await tx.guildExpeditionMember.findMany({
      where: { expeditionId },
    });

    for (const m of members) {
      const regenHp = Math.floor(m.maxHp * EXPEDITION_CONSTANTS.REST_HP_REGEN);
      const regenStamina = Math.floor(m.maxStamina * EXPEDITION_CONSTANTS.REST_STAMINA_REGEN);
      const regenMana = Math.floor(m.maxMana * EXPEDITION_CONSTANTS.REST_MANA_REGEN);

      const newHp = Math.min(m.currentHp + regenHp, m.maxHp);
      const newStamina = Math.min(m.currentStamina + regenStamina, m.maxStamina);
      const newMana = Math.min(m.currentMana + regenMana, m.maxMana);

      await tx.guildExpeditionMember.update({
        where: { id: m.id },
        data: { currentHp: newHp, currentStamina: newStamina, currentMana: newMana },
      });
    }

    // Snapshot player state for wipe recovery in the next room
    const snapshot = {
      mobs: rooms[nextRoom]?.mobs ?? [],
      members: await getMembers(expeditionId, tx),
    };
    await tx.guildExpedition.update({
      where: { id: expeditionId },
      data: { roomStartSnapshot: JSON.parse(JSON.stringify(snapshot)) },
    });
    return true;
  });
  if (!isFirst) return;
  roundTimerRegistry.schedule('guildExpedition', expeditionId, nextRoundAt, getIo);

  await rewardRoom(expedition);
}

// ---------------------------------------------------------------------------
// Handle Wipe
// ---------------------------------------------------------------------------

export async function handleWipe(seen: SeenExpedition): Promise<void> {
  const expeditionId = seen.id;
  const expedition = await prisma.guildExpedition.findUnique({
    where: { id: expeditionId },
    include: {
      guild: { select: { seasonId: true } },
      members: { include: { player: { select: { username: true } } } },
    },
  });
  if (!expedition) return;

  // Clear combat snapshots for the lost room
  await clearRoomSnapshots(expeditionId, seen.currentRoom);

  const newWipeCount = seen.wipeCount + 1;
  const newAttemptLogs = buildUpdatedAttemptLogs(expedition);

  if (newWipeCount >= EXPEDITION_CONSTANTS.MAX_ATTEMPTS) {
    // Auto-abandon: max attempts reached
    const failed = await updateActiveExpedition(prisma, seen, {
      wipeCount: newWipeCount,
      expeditionAttemptLogs: JSON.parse(JSON.stringify(newAttemptLogs)),
      status: 'failed',
      completedAt: new Date(),
      nextRoundAt: null,
    });
    if (!failed) return;
    roundTimerRegistry.cancel('guildExpedition', expeditionId);

    // Set per-player-per-tier cooldowns on max-attempt failure
    await tryStep('cooldowns', { expeditionId }, () => setExpeditionCooldowns(expeditionId, expedition.tier));

    await tryStep('guild log', { expeditionId }, () => addGuildLog(
      expedition.guildId,
      'expedition_failed',
      `Expedition failed after ${newWipeCount} attempts`,
      { expeditionId, wipeCount: newWipeCount },
    ));

    // Notify expedition members of failure
    for (const member of expedition.members) {
      void notifyPlayer(member.playerId, 'expeditionFinished', {
        title: 'Expedition Failed',
        body: `Your Tier ${expedition.tier} expedition failed after ${newWipeCount} attempts.`,
        tag: 'expedition-finished',
        data: { type: 'expedition', expeditionId },
      }, { tier: expedition.tier, outcome: 'failed', attempts: newWipeCount });
    }

    await cleanupExpeditionBots(expeditionId);
    return;
  }

  // Reset to recruiting: delete all members, regenerate rooms using same theme
  const wipeTheme = EXPEDITION_THEMES_BY_ID.get(expedition.themeId ?? '');
  if (!wipeTheme) {
    throw new AppError(500, 'Theme not found for expedition', 'NO_THEMES');
  }
  const rooms = generateExpeditionRooms(
    expedition.tier - 1,
    await loadExpeditionTheme(wipeTheme, expedition.guild.seasonId),
  );

  // Collect bot player IDs before the transaction deletes GuildExpeditionMember rows
  const botMembers = await prisma.guildExpeditionMember.findMany({
    where: { expeditionId, player: { isBot: true } },
    select: { playerId: true },
  });
  const nextRoundAt = new Date(Date.now() + EXPEDITION_CONSTANTS.SIGNUP_WINDOW_MS);

  const recruiting = await prisma.$transaction(async (tx) => {
    const reset = await updateActiveExpedition(tx, seen, {
      wipeCount: newWipeCount,
      expeditionAttemptLogs: JSON.parse(JSON.stringify(newAttemptLogs)),
      status: 'recruiting',
      currentRoom: 0,
      totalRooms: rooms.length,
      roomDefinitions: JSON.parse(JSON.stringify(rooms)),
      roomStartSnapshot: Prisma.DbNull,
      roundNumber: 0,
      roundSummaries: Prisma.DbNull,
      nextRoundAt,
    });
    if (reset) await tx.guildExpeditionMember.deleteMany({ where: { expeditionId } });
    return reset;
  });
  if (!recruiting) return;
  roundTimerRegistry.schedule('guildExpedition', expeditionId, nextRoundAt, getIo);

  // Delete bot Player records after members are removed
  if (botMembers.length > 0) {
    await tryStep('bots', { expeditionId }, () => prisma.player.deleteMany({
      where: { id: { in: botMembers.map((m) => m.playerId) } },
    }));
  }

  await tryStep('guild log', { expeditionId }, () => addGuildLog(
    expedition.guildId,
    'expedition_wipe',
    `Expedition wipe in room ${seen.currentRoom + 1} (attempt ${newWipeCount}/${EXPEDITION_CONSTANTS.MAX_ATTEMPTS})`,
    { expeditionId, roomIndex: seen.currentRoom, attempt: newWipeCount },
  ));
}

// ---------------------------------------------------------------------------
// Complete Expedition
// ---------------------------------------------------------------------------

export async function completeExpedition(seen: SeenExpedition): Promise<void> {
  const expeditionId = seen.id;
  const expedition = await prisma.guildExpedition.findUnique({
    where: { id: expeditionId },
    include: { members: { include: { player: { select: { username: true } } } } },
  });
  if (!expedition) return;

  // Archive final successful attempt's logs alongside previous wipe attempts
  const finalAttemptLogs = buildUpdatedAttemptLogs(expedition, { outcome: 'completed' });

  // Set status completed
  const completed = await updateActiveExpedition(prisma, seen, {
    status: 'completed',
    completedAt: new Date(),
    nextRoundAt: null,
    expeditionAttemptLogs: JSON.parse(JSON.stringify(finalAttemptLogs)),
  });
  if (!completed) return;
  roundTimerRegistry.cancel('guildExpedition', expeditionId);

  logger.info({
    expeditionId,
    guildId: expedition.guildId,
  }, 'Expedition completed');

  // Set per-player-per-tier cooldowns
  await tryStep('cooldowns', { expeditionId }, () => setExpeditionCooldowns(expeditionId, expedition.tier));

  await rewardRoom(expedition);

  // Award completion bonus tokens
  const rooms = parseJsonArray<ExpeditionRoomDefinition>(expedition.roomDefinitions, 'roomDefinitions');
  const roomTypes = rooms.map(r => r.roomType);
  await tryStep('completion bonus', { expeditionId }, () => (
    awardCompletionBonus(expedition.members, expedition.tier, roomTypes, expeditionId)
  ));

  // Award guild XP completion bonus
  await tryStep('guild XP bonus', { expeditionId }, () => prisma.guild.update({
    where: { id: expedition.guildId },
    data: { xp: { increment: EXPEDITION_CONSTANTS.GUILD_XP_COMPLETION_BONUS } },
  }));

  await tryStep('guild log', { expeditionId }, () => addGuildLog(
    expedition.guildId,
    'expedition_completed',
    `Tier ${expedition.tier} expedition completed!`,
    { expeditionId },
  ));

  // Notify expedition members
  for (const member of expedition.members) {
    void notifyPlayer(member.playerId, 'expeditionFinished', {
      title: 'Expedition Complete!',
      body: `Your Tier ${expedition.tier} expedition was victorious!`,
      tag: 'expedition-finished',
      data: { type: 'expedition', expeditionId },
    }, { tier: expedition.tier, outcome: 'victory' });
  }

  await cleanupExpeditionBots(expeditionId);
}
