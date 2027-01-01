import { EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import type { Server } from 'socket.io';
import { prisma, type Prisma } from '@pocketrealm/database';
import {
  EXPEDITION_CONSTANTS, type ExpeditionRoomDefinition, type ExpeditionRoundLog, type GameNumbers, type RaidRoundInput, type RaidParticipant, type RaidThreatEntry, type ExpeditionMobState, type PotionConsumed } from '@pocketrealm/shared';
import {
  resolveRaidRound,
  buildPlayerCombatStats,
  initThreatTable,
} from '@pocketrealm/game-engine';
import { AppError } from '../middleware/errorHandler';
import { normalizePlayerAttributes } from './attributesService';
import { addGuildLog } from './guildService';
import { preparePlayerForCombat, applyGuildCombatModifiers, fetchFreshTemplateData } from './combatOrchestrationService';
import { deductConsumedPotions } from './potionService';
import { parseJsonArray } from '../utils/jsonColumnSchemas';
import { lockPlayers } from '../utils/rowLocks';
import { getIo } from '../socket';
import { snapshotCombatData, getCombatSnapshot, type ExpeditionCombatSnapshot } from './expeditionCombatCache';
import { getRoundInterval, getExpeditionFighter, cleanupExpeditionBots, loadExpeditionTheme, tryStep } from './expeditionHelpers';
import { addTokens, getRoomTokens } from './expeditionLootService';
import { handleRoomCleared, handleWipe, startExpedition, updateActiveExpedition, type SeenExpedition } from './expeditionTransitionService';
import { getGameNumbers } from './gameNumbersService';
import { roundTimerRegistry } from './roundTimerRegistry';

type DueExpeditionRef = {
  id: string;
  status: string;
  nextRoundAt: Date | null;
};

type RecruitingExpeditionForResolution = DueExpeditionRef & {
  guildId: string;
  tier: number;
  roomDefinitions: unknown;
  _count: { members: number };
};

// ---------------------------------------------------------------------------
// Shared Helpers: Summon Pool & Room Mob State
// ---------------------------------------------------------------------------

async function buildSummonPool(themeId: string | null, seasonId: string | null): Promise<ExpeditionMobState[]> {
  const themeInCode = EXPEDITION_THEMES_BY_ID.get(themeId ?? '');
  if (!themeInCode) return [];

  const theme = await loadExpeditionTheme(themeInCode, seasonId);

  return [theme.regularAdd, theme.casterAdd].map((add, i) => ({
    id: `summon-template-${i}`,
    mobTemplateId: add.mobTemplateId ?? '',
    name: add.name,
    prefix: null,
    hp: add.hp,
    maxHp: add.hp,
    stats: { ...add.stats, hp: add.hp, maxHp: add.hp },
    actionTemplate: [...add.actionTemplate],
    activeEffects: [],
  }));
}

async function recordExpeditionKills(
  themeId: string,
  playerIds: string[],
  mobsBefore: ExpeditionMobState[],
  mobsAfter: ExpeditionMobState[],
): Promise<void> {
  const afterIds = new Set(mobsAfter.filter(m => m.hp > 0).map(m => m.id));
  const killedMobs = mobsBefore.filter(m => m.hp > 0 && !afterIds.has(m.id));
  if (killedMobs.length === 0) return;

  const killCounts = new Map<string, number>();
  for (const mob of killedMobs) {
    killCounts.set(mob.mobTemplateId, (killCounts.get(mob.mobTemplateId) ?? 0) + 1);
  }

  await prisma.$transaction(
    playerIds.flatMap(playerId =>
      [...killCounts].map(([mobTemplateId, count]) =>
        prisma.playerExpeditionBestiary.upsert({
          where: { playerId_mobTemplateId: { playerId, mobTemplateId } },
          create: { playerId, mobTemplateId, theme: themeId, killCount: count },
          update: { killCount: { increment: count } },
        }),
      ),
    ),
  );
}

function buildUpdatedRoomMobs(
  currentRoomDef: ExpeditionRoomDefinition,
  mobsAfter: ExpeditionMobState[],
  rooms: ExpeditionRoomDefinition[],
  currentRoom: number,
): ExpeditionRoomDefinition[] {
  const updatedRooms = [...rooms];
  const existingMobIds = new Set(currentRoomDef.mobs.map(m => m.id));
  const updatedMobs = currentRoomDef.mobs.map(mob => {
    const afterMob = mobsAfter.find(m => m.id === mob.id);
    return afterMob
      ? { ...mob, hp: afterMob.hp, activeEffects: afterMob.activeEffects, actionTemplate: afterMob.actionTemplate }
      : { ...mob, hp: 0 };
  });
  for (const afterMob of mobsAfter) {
    if (!existingMobIds.has(afterMob.id)) updatedMobs.push(afterMob);
  }
  updatedRooms[currentRoom] = { ...currentRoomDef, mobs: updatedMobs };
  return updatedRooms;
}

type MemberAfterRound = {
  playerId: string;
  data: Prisma.GuildExpeditionMemberUpdateManyMutationInput;
  potionsConsumed: PotionConsumed[];
};

/**
 * Saves a round as a whole, because an officer can force the next one as soon as the expedition shows this one. Holds
 * whoever drank, so that they can't sell the same potions meanwhile. Returns false if another request was faster, also
 * if the expedition no longer has this `nextRoundAt`.
 */
async function saveRound(
  seen: SeenExpedition,
  nextRoundAt: Date | { not: null },
  data: Prisma.GuildExpeditionUpdateManyMutationInput,
  members: MemberAfterRound[],
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    if (!(await updateActiveExpedition(tx, seen, data, nextRoundAt))) return false;

    await lockPlayers(tx, ...members.filter(m => m.potionsConsumed.length > 0).map(m => m.playerId));
    for (const member of members) {
      await tx.guildExpeditionMember.updateMany({
        where: { expeditionId: seen.id, playerId: member.playerId },
        data: member.data,
      });
      await deductConsumedPotions(member.playerId, member.potionsConsumed, tx);
    }
    return true;
  });
}

// ---------------------------------------------------------------------------
// Build Raid Participant
// ---------------------------------------------------------------------------

type BuildParticipantInput = {
  playerId: string; currentHp: number; currentStamina: number; currentMana: number;
  templateRound: number; activeEffects: unknown;
  targetMobId?: string | null; healTargetPlayerId?: string | null;
  player?: { username: string };
};

async function fetchCombatDataForSnapshot(
  member: BuildParticipantInput,
  numbers: GameNumbers,
): Promise<ExpeditionCombatSnapshot> {
  const { equipmentStats, progression, setBonuses, maxHp } = await getExpeditionFighter(member.playerId, numbers);

  const prep = await preparePlayerForCombat(member.playerId, {
    maxHp,
    preloaded: { equipmentStats, progression },
  });
  const { manaRegenPerRound } = prep.resources;

  return {
    equipmentStats: {
      ...prep.equipmentStats,
      critChance: prep.equipmentStats.critChance + setBonuses.critChancePercent / 100,
    },
    attackSkill: prep.attackSkill,
    attackLevel: prep.attackLevel,
    progression: { attributes: prep.progression.attributes },
    guildMods: { combatDamage: prep.guildMods.combatDamage, defenseBoost: prep.guildMods.defenseBoost },
    perActionScaling: prep.perActionScaling,
    maxHp,
    maxStamina: prep.resources.maxStamina,
    staminaRegenPerRound: prep.resources.staminaRegenPerRound,
    maxMana: prep.resources.maxMana,
    manaRegenPerRound: manaRegenPerRound + (manaRegenPerRound * setBonuses.manaRegenPercent) / 100,
    setBonuses,
  };
}

async function buildParticipantFromSnapshot(
  member: BuildParticipantInput,
  snapshot: ExpeditionCombatSnapshot,
  numbers: GameNumbers,
): Promise<RaidParticipant> {
  const stats = buildPlayerCombatStats(
    snapshot.maxHp, snapshot.maxHp,
    {
      attackStyle: snapshot.attackSkill,
      skillLevel: snapshot.attackLevel,
      // A server that doesn't know the newer attributes may have written the snapshot
      attributes: normalizePlayerAttributes(snapshot.progression.attributes),
    },
    snapshot.equipmentStats,
    numbers,
  );
  applyGuildCombatModifiers(stats, snapshot.guildMods);

  // Fetch template + actions + potions fresh each round (not cached)
  const fresh = await fetchFreshTemplateData(member.playerId, snapshot.maxHp);

  const effects = Array.isArray(member.activeEffects) ? member.activeEffects : [];

  return {
    playerId: member.playerId,
    username: member.player?.username,
    targetMobId: member.targetMobId ?? null,
    healTargetPlayerId: member.healTargetPlayerId ?? null,
    stats,
    template: fresh.playerTemplate.map(s => ({
      actionId: s.actionId,
      condition: s.condition,
      thenActionId: s.thenActionId ?? undefined,
      sortOrder: s.sortOrder,
    })),
    actionDefinitions: fresh.actionDefinitions,
    // Gear that came off since the last room no longer carries HP
    hp: Math.min(member.currentHp, snapshot.maxHp),
    maxHp: snapshot.maxHp,
    stamina: member.currentStamina,
    maxStamina: snapshot.maxStamina,
    staminaRegenPerRound: snapshot.staminaRegenPerRound,
    mana: member.currentMana,
    maxMana: snapshot.maxMana,
    manaRegenPerRound: snapshot.manaRegenPerRound,
    templateRound: member.templateRound,
    activeEffects: effects as RaidParticipant['activeEffects'],
    availablePotions: fresh.potionPool,
    setBonuses: snapshot.setBonuses,
  };
}

async function fetchAndStoreSnapshots(
  aliveMembers: BuildParticipantInput[],
  expeditionId: string,
  roomIndex: number,
  numbers: GameNumbers,
): Promise<{ playerId: string; snapshot: ExpeditionCombatSnapshot }[]> {
  const snapshots = await Promise.all(
    aliveMembers.map(async m => ({
      playerId: m.playerId,
      snapshot: await fetchCombatDataForSnapshot(m, numbers),
    })),
  );
  // Fire-and-forget Redis writes
  void Promise.all(
    snapshots.map(s => snapshotCombatData(expeditionId, roomIndex, s.playerId, s.snapshot)),
  );
  return snapshots;
}

async function buildRaidParticipant(
  member: BuildParticipantInput,
  expeditionId: string,
  roomIndex: number,
  numbers: GameNumbers,
): Promise<RaidParticipant> {
  const snapshot = await getCombatSnapshot(expeditionId, roomIndex, member.playerId)
    ?? await fetchCombatDataForSnapshot(member, numbers);
  return buildParticipantFromSnapshot(member, snapshot, numbers);
}

function isExpeditionStepDue(expedition: DueExpeditionRef | null): expedition is DueExpeditionRef {
  return Boolean(
    expedition
    && (expedition.status === 'recruiting' || expedition.status === 'in_progress')
    && expedition.nextRoundAt
    && expedition.nextRoundAt.getTime() <= Date.now(),
  );
}

async function resolveRecruitingWindowForExpedition(
  expeditionId: string,
  preloaded?: RecruitingExpeditionForResolution,
): Promise<void> {
  const now = new Date();
  const exp = preloaded ?? await prisma.guildExpedition.findUnique({
    where: { id: expeditionId },
    include: { _count: { select: { members: true } } },
  });
  if (!isExpeditionStepDue(exp) || exp.status !== 'recruiting') return;

  const minParticipants = EXPEDITION_CONSTANTS.MIN_PARTICIPANTS_BY_TIER[exp.tier - 1];
  const memberCount = exp._count.members;

  if (memberCount >= minParticipants) {
    if (!await startExpedition(exp, now)) return;

    await addGuildLog(
      exp.guildId,
      'expedition_started',
      `Tier ${exp.tier} expedition started with ${memberCount} members`,
      { expeditionId: exp.id },
    );

    return;
  }

  const updated = await prisma.guildExpedition.updateMany({
    where: {
      id: exp.id,
      status: 'recruiting',
      nextRoundAt: { lte: now },
    },
    data: {
      status: 'failed',
      completedAt: now,
      nextRoundAt: null,
    },
  });
  if (updated.count === 0) return;
  roundTimerRegistry.cancel('guildExpedition', exp.id);

  await tryStep('guild log', { expeditionId: exp.id }, () => addGuildLog(
    exp.guildId,
    'expedition_failed',
    `Tier ${exp.tier} expedition failed - not enough participants (${memberCount}/${minParticipants})`,
    { expeditionId: exp.id },
  ));

  await cleanupExpeditionBots(exp.id);
}

async function resolveCombatRoundForExpedition(
  expeditionId: string,
  io: Server | null,
): Promise<void> {
  await resolveExpeditionRound(expeditionId, io, { requireDue: true });
}

// ---------------------------------------------------------------------------
// Check & Resolve Expedition Rounds (background timer entry point)
// ---------------------------------------------------------------------------

export async function checkAndResolveExpeditionRounds(io: Server | null): Promise<void> {
  const now = new Date();
  const dueExpeditions = await prisma.guildExpedition.findMany({
    where: {
      status: { in: ['recruiting', 'in_progress'] },
      // Without a time a server can have stopped between two rooms
      OR: [{ nextRoundAt: { lte: now } }, { nextRoundAt: null }],
    },
    include: { _count: { select: { members: true } } },
  });

  for (const exp of dueExpeditions) {
    // Anybody's page view comes here, so one expedition that fails must not spoil the page or stop the others
    await tryStep('due step', { expeditionId: exp.id }, () => (
      exp.status === 'recruiting'
        ? resolveRecruitingWindowForExpedition(exp.id, exp)
        : resolveCombatRoundForExpedition(exp.id, io)
    ));
  }
}

export async function resolveDueExpeditionStep(
  expeditionId: string,
  io: Server | null,
): Promise<void> {
  const calledAt = new Date();
  const expedition = await prisma.guildExpedition.findUnique({
    where: { id: expeditionId },
    select: { status: true },
  });
  if (expedition?.status === 'recruiting') await resolveRecruitingWindowForExpedition(expeditionId);
  if (expedition?.status === 'in_progress') await resolveCombatRoundForExpedition(expeditionId, io);

  // Another server can have been faster, but it can also stop before the next step. So this one waits for it as well.
  // It also waits again if its timer came a moment too early.
  const next = await prisma.guildExpedition.findUnique({
    where: { id: expeditionId },
    select: { nextRoundAt: true },
  });
  if (next?.nextRoundAt && next.nextRoundAt > calledAt) {
    roundTimerRegistry.schedule('guildExpedition', expeditionId, next.nextRoundAt, getIo);
  }
}

// ---------------------------------------------------------------------------
// Resolve Expedition Round
// ---------------------------------------------------------------------------

export async function resolveExpeditionRound(
  expeditionId: string,
  io: Server | null,
  options: { requireDue?: boolean } = {},
): Promise<void> {
  const expedition = await prisma.guildExpedition.findUnique({
    where: { id: expeditionId },
    include: {
      guild: { select: { seasonId: true } },
      members: { include: { player: { select: { username: true } } } },
    },
  });
  if (!expedition || expedition.status !== 'in_progress') return;
  // Without a time the room has ended, but the next one is not open yet
  if (options.requireDue && expedition.nextRoundAt && !isExpeditionStepDue(expedition)) return;

  const rooms = parseJsonArray<ExpeditionRoomDefinition>(expedition.roomDefinitions, 'roomDefinitions');
  const currentRoomDef = rooms[expedition.currentRoom];
  if (!currentRoomDef) return;

  // The mobs first, because the last mob and the last member can fall in the same round. Then the room is cleared.
  const survivingMobs = currentRoomDef.mobs.filter(m => m.hp > 0);
  if (survivingMobs.length === 0) {
    await handleRoomCleared(expedition);
    return;
  }

  const aliveMembers = expedition.members.filter(m => !m.isKnockedOut && m.currentHp > 0);
  if (aliveMembers.length === 0) {
    await handleWipe(expedition);
    return;
  }

  // Both sides still stand, so a server in another language has just opened this room and is about to set its time
  if (!expedition.nextRoundAt) return;

  const numbers = await getGameNumbers();
  let participants: RaidParticipant[];
  if (expedition.roundNumber === 0) {
    const snapshots = await fetchAndStoreSnapshots(aliveMembers, expeditionId, expedition.currentRoom, numbers);
    participants = await Promise.all(
      aliveMembers.map((m, i) => buildParticipantFromSnapshot(m, snapshots[i].snapshot, numbers)),
    );
  } else {
    participants = await Promise.all(
      aliveMembers.map(m => buildRaidParticipant(m, expeditionId, expedition.currentRoom, numbers)),
    );
  }

  const nextRound = expedition.roundNumber + 1;
  let threatTable: RaidThreatEntry[];
  if (expedition.roundNumber === 0) {
    threatTable = initThreatTable(aliveMembers.map(m => m.playerId));
  } else {
    threatTable = initThreatTable(aliveMembers.map(m => m.playerId));
    for (const member of aliveMembers) {
      const entry = threatTable.find(e => e.playerId === member.playerId);
      if (entry) entry.threat = member.threatValue;
    }
  }

  const summonPool = await buildSummonPool(expedition.themeId, expedition.guild.seasonId);

  const input: RaidRoundInput = {
    mobs: survivingMobs,
    participants,
    threatTable,
    roundNumber: nextRound,
    numbers,
    environmentalDotPercent: currentRoomDef.environmentalDotPercent,
    summonPool,
  };

  const result = resolveRaidRound(input);

  const updatedRooms = buildUpdatedRoomMobs(currentRoomDef, result.mobsAfter, rooms, expedition.currentRoom);

  const roundLog: ExpeditionRoundLog = {
    ...result.roundLog,
    roomIndex: expedition.currentRoom,
  };
  const existingLogs = parseJsonArray<ExpeditionRoundLog>(expedition.roundSummaries, 'roundSummaries');
  const newSummaries = [...existingLogs, roundLog];

  const nextRoundAt = result.roomCleared || result.allPlayersDead
    ? null
    : new Date(Date.now() + getRoundInterval(rooms, expedition.currentRoom));

  const saved = await saveRound(
    expedition,
    { not: null },
    {
      roundNumber: nextRound,
      roomDefinitions: JSON.parse(JSON.stringify(updatedRooms)),
      roundSummaries: JSON.parse(JSON.stringify(newSummaries)),
      nextRoundAt,
    },
    result.participantResults.map(pr => {
      const threatEntry = result.threatTableAfter.find(t => t.playerId === pr.playerId);
      const fighter = participants.find(p => p.playerId === pr.playerId);
      return {
        playerId: pr.playerId,
        potionsConsumed: pr.potionsConsumed,
        data: {
          currentHp: pr.hpAfter,
          maxHp: fighter?.maxHp, // the rest after the room heals up to it
          currentStamina: pr.staminaAfter,
          currentMana: pr.manaAfter,
          totalDamage: { increment: pr.damageDealt },
          totalHealing: { increment: pr.healingDone },
          roomDamage: { increment: pr.damageDealt },
          roomHealing: { increment: pr.healingDone },
          isKnockedOut: pr.isDead,
          ...(pr.isDead ? { targetMobId: null } : {}),
          templateRound: pr.templateRoundAfter,
          activeEffects: JSON.parse(JSON.stringify(pr.activeEffectsAfter)),
          threatValue: threatEntry?.threat ?? 0,
        },
      };
    }),
  );
  if (!saved) {
    // Another request was faster. If its round has ended the room, whoever comes first opens the next one.
    await resolveCombatRoundForExpedition(expeditionId, io);
    return;
  }

  // At the end of a room the old timer stays until the next step is saved, so that it can repeat that step
  if (nextRoundAt) roundTimerRegistry.schedule('guildExpedition', expeditionId, nextRoundAt, getIo);

  const { themeId } = expedition;
  if (themeId) {
    const participantIds = aliveMembers.map(m => m.playerId);
    await tryStep('kills', { expeditionId }, () => (
      recordExpeditionKills(themeId, participantIds, survivingMobs, result.mobsAfter)
    ));
  }

  const fought = { ...expedition, roundNumber: nextRound };
  if (result.roomCleared) {
    await handleRoomCleared(fought);
  } else if (result.allPlayersDead) {
    await handleWipe(fought);
  }
}

// ---------------------------------------------------------------------------
// Auto-Resolve Room
// ---------------------------------------------------------------------------

export interface AutoResolveResult {
  outcome: 'cleared' | 'wiped';
  roundsResolved: number;
  roundLogs: ExpeditionRoundLog[];
  tokensAwarded: number;
}

export async function autoResolveRoom(expeditionId: string): Promise<AutoResolveResult> {
  const expedition = await prisma.guildExpedition.findUnique({
    where: { id: expeditionId },
    include: {
      guild: { select: { seasonId: true } },
      members: { include: { player: { select: { username: true } } } },
    },
  });
  if (!expedition || expedition.status !== 'in_progress') {
    throw new AppError(400, 'Expedition is not active', 'NOT_ACTIVE');
  }
  if (expedition.roundNumber !== 0) {
    throw new AppError(400, 'Room already has rounds resolved — cannot auto-resolve', 'ROUND_IN_PROGRESS');
  }

  // Puts the next round off while this calculates. If this fails or the server stops, that round still comes.
  // Nothing waits longer than a rest, so it never comes sooner than before.
  const postponedTo = new Date(Date.now() + EXPEDITION_CONSTANTS.REST_DURATION_MS);
  if (!(await updateActiveExpedition(prisma, expedition, { nextRoundAt: postponedTo }))) {
    throw new AppError(409, 'Room was modified by another process', 'CONCURRENT_MODIFICATION');
  }

  const rooms = parseJsonArray<ExpeditionRoomDefinition>(expedition.roomDefinitions, 'roomDefinitions');
  const currentRoomDef = rooms[expedition.currentRoom];
  if (!currentRoomDef) {
    throw new AppError(400, 'No room to resolve', 'NO_ROOM');
  }

  const aliveMembers = expedition.members.filter(m => !m.isKnockedOut && m.currentHp > 0);
  if (aliveMembers.length === 0) {
    await handleWipe(expedition);
    return { outcome: 'wiped', roundsResolved: 0, roundLogs: [], tokensAwarded: 0 };
  }

  const numbers = await getGameNumbers();
  const snapshots = await fetchAndStoreSnapshots(aliveMembers, expeditionId, expedition.currentRoom, numbers);
  const participants: RaidParticipant[] = await Promise.all(
    aliveMembers.map((m, i) => buildParticipantFromSnapshot(m, snapshots[i].snapshot, numbers)),
  );

  const summonPool = await buildSummonPool(expedition.themeId, expedition.guild.seasonId);

  let mobs = currentRoomDef.mobs.filter(m => m.hp > 0);
  let threatTable = initThreatTable(aliveMembers.map(m => m.playerId));
  const allRoundLogs: ExpeditionRoundLog[] = [];
  const potionsByPlayer = new Map<string, PotionConsumed[]>();
  const damageByPlayer = new Map<string, number>();
  const healingByPlayer = new Map<string, number>();
  const isDeadByPlayer = new Map<string, boolean>();
  let roundNumber = 0;

  while (roundNumber < EXPEDITION_CONSTANTS.AUTO_RESOLVE_MAX_ROUNDS) {
    roundNumber++;

    const survivingMobs = mobs.filter(m => m.hp > 0);
    if (survivingMobs.length === 0) break;

    const alivePlayers = participants.filter(p => p.hp > 0);
    if (alivePlayers.length === 0) break;

    const input: RaidRoundInput = {
      mobs: survivingMobs,
      participants: alivePlayers,
      threatTable,
      roundNumber,
      numbers,
      environmentalDotPercent: currentRoomDef.environmentalDotPercent,
      summonPool: summonPool.map(s => ({ ...s, activeEffects: [] })),
    };

    const result = resolveRaidRound(input);

    for (const pr of result.participantResults) {
      const p = participants.find(pp => pp.playerId === pr.playerId);
      if (!p) continue;

      p.hp = pr.hpAfter;
      p.stamina = pr.staminaAfter;
      p.mana = pr.manaAfter;
      p.templateRound = pr.templateRoundAfter;
      p.activeEffects = pr.activeEffectsAfter as typeof p.activeEffects;

      for (const consumed of pr.potionsConsumed) {
        const idx = p.availablePotions.findIndex(pot => pot.templateId === consumed.templateId);
        if (idx >= 0) p.availablePotions.splice(idx, 1);
      }

      if (pr.potionsConsumed.length > 0) {
        const existing = potionsByPlayer.get(pr.playerId) ?? [];
        existing.push(...pr.potionsConsumed);
        potionsByPlayer.set(pr.playerId, existing);
      }

      damageByPlayer.set(pr.playerId, (damageByPlayer.get(pr.playerId) ?? 0) + pr.damageDealt);
      healingByPlayer.set(pr.playerId, (healingByPlayer.get(pr.playerId) ?? 0) + pr.healingDone);
      isDeadByPlayer.set(pr.playerId, pr.isDead);
    }

    mobs = result.mobsAfter;
    threatTable = result.threatTableAfter;

    allRoundLogs.push({ ...result.roundLog, roomIndex: expedition.currentRoom });

    if (result.roomCleared || result.allPlayersDead) break;
  }

  const outcome = mobs.filter(m => m.hp > 0).length === 0 ? 'cleared' : 'wiped';
  // Both sides can still stand after the last round that is allowed. Then the next one keeps its time as well.
  const isUndecided = outcome === 'wiped' && participants.some(p => p.hp > 0);

  const updatedRooms = buildUpdatedRoomMobs(currentRoomDef, mobs, rooms, expedition.currentRoom);

  const saved = await saveRound(
    expedition,
    postponedTo,
    {
      roundNumber,
      roomDefinitions: JSON.parse(JSON.stringify(updatedRooms)),
      roundSummaries: JSON.parse(JSON.stringify(allRoundLogs)),
      nextRoundAt: isUndecided ? postponedTo : null,
    },
    participants.map(p => {
      const threatEntry = threatTable.find(t => t.playerId === p.playerId);
      const totalDamage = damageByPlayer.get(p.playerId) ?? 0;
      const totalHealing = healingByPlayer.get(p.playerId) ?? 0;
      const isKnockedOut = isDeadByPlayer.get(p.playerId) ?? p.hp <= 0;

      return {
        playerId: p.playerId,
        potionsConsumed: potionsByPlayer.get(p.playerId) ?? [],
        data: {
          currentHp: p.hp,
          maxHp: p.maxHp,
          currentStamina: p.stamina,
          currentMana: p.mana,
          totalDamage: { increment: totalDamage },
          totalHealing: { increment: totalHealing },
          roomDamage: { increment: totalDamage },
          roomHealing: { increment: totalHealing },
          isKnockedOut,
          ...(isKnockedOut ? { targetMobId: null } : {}),
          templateRound: p.templateRound,
          activeEffects: JSON.parse(JSON.stringify(p.activeEffects)),
          threatValue: threatEntry?.threat ?? 0,
        },
      };
    }),
  );
  if (!saved) {
    throw new AppError(409, 'Room was modified by another process', 'CONCURRENT_MODIFICATION');
  }

  const { themeId } = expedition;
  if (themeId) {
    const initialMobs = currentRoomDef.mobs.filter(m => m.hp > 0);
    const survivorIds = aliveMembers
      .filter(m => !isDeadByPlayer.get(m.playerId))
      .map(m => m.playerId);
    await tryStep('kills', { expeditionId }, () => recordExpeditionKills(themeId, survivorIds, initialMobs, mobs));
  }

  const fought = { ...expedition, roundNumber };
  let tokensAwarded = 0;
  if (outcome === 'wiped') {
    await handleWipe(fought);
  } else {
    await handleRoomCleared(fought);

    // Somebody else can have left the room first. It is cleared all the same, unless an officer gave up before that.
    const after = await prisma.guildExpedition.findUnique({
      where: { id: expeditionId },
      select: { status: true, currentRoom: true },
    });
    if (after && (after.status !== 'failed' || after.currentRoom > expedition.currentRoom)) {
      const normalTokens = getRoomTokens(currentRoomDef.roomType, expedition.tier);
      const bonusTokens = Math.floor(normalTokens * EXPEDITION_CONSTANTS.AUTO_RESOLVE_TOKEN_BONUS_PERCENT);
      tokensAwarded = normalTokens + bonusTokens;

      if (bonusTokens > 0) {
        await tryStep('auto-resolve bonus', { expeditionId }, () => (
          addTokens(expedition.members.map(m => m.playerId), bonusTokens)
        ));
      }
    }
  }

  return { outcome, roundsResolved: roundNumber, roundLogs: allRoundLogs, tokensAwarded };
}
