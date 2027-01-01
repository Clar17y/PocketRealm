import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { EXPEDITION_THEMES, EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { prisma, type Companion, type CompanionRaid, type Prisma } from '@pocketrealm/database';
import {
  EXPEDITION_CONSTANTS,
  getExpeditionLevelRequirement,
  type CompanionData,
  type CompanionRaidData,
  type CompanionRaidFight,
  type CompanionRaidOrders,
  type CompanionRaidOverview,
  type ExpeditionMobState,
  type ExpeditionRoomDefinition,
  type ExpeditionRoundLog,
  type ExpeditionTheme,
  type GameNumbers,
  type RaidMemberData,
  type RaidParticipant,
  type StateUpdates,
} from '@pocketrealm/shared';
import { generateExpeditionRooms } from '@pocketrealm/game-engine';
import { AppError } from '../middleware/errorHandler';
import { parseJsonArray } from '../utils/jsonColumnSchemas';
import { lockPlayers } from '../utils/rowLocks';
import { loadExpeditionTheme, toMobInfo, tryStep } from './expeditionHelpers';
import { getCompletionTokens, getRoomTokens } from './expeditionLootService';
import {
  buildParticipantFromSnapshot,
  buildSummonPool,
  fetchCombatDataForSnapshot,
  recordExpeditionKills,
} from './expeditionRoundService';
import { getGameNumbers } from './gameNumbersService';
import { getHpState } from './hpService';
import { deductConsumedPotions } from './potionService';
import { fightRaidRounds } from './raidFight';
import { buildInventoryStateUpdates, fetchInventoryMeta, fetchItemDTOs } from './stateUpdateHelpers';
import { spendPlayerTurnsTx, type SpendTurnsResult } from './turnBankService';

interface PartyMember extends RaidMemberData {
  templateRound: number;
  tauntRoundsRemaining: number;
}

/** A row with its JSON columns read. */
type Raid = Omit<CompanionRaid, 'rooms' | 'mobs' | 'party' | 'roundLogs'> & {
  rooms: ExpeditionRoomDefinition[];
  mobs: ExpeditionMobState[];
  party: PartyMember[];
  roundLogs: ExpeditionRoundLog[];
};

function toRaid(row: CompanionRaid): Raid {
  return {
    ...row,
    rooms: parseJsonArray<ExpeditionRoomDefinition>(row.rooms, 'companionRaid.rooms'),
    mobs: parseJsonArray<ExpeditionMobState>(row.mobs, 'companionRaid.mobs'),
    party: parseJsonArray<PartyMember>(row.party, 'companionRaid.party'),
    roundLogs: parseJsonArray<ExpeditionRoundLog>(row.roundLogs, 'companionRaid.roundLogs'),
  };
}

function toRaidData(raid: Raid): CompanionRaidData {
  return {
    id: raid.id,
    themeId: raid.themeId,
    status: raid.status as CompanionRaidData['status'],
    attempt: raid.attempt,
    currentRoom: raid.currentRoom,
    roomTypes: raid.rooms.map(({ roomType }) => roomType),
    roundNumber: raid.roundNumber,
    mobs: raid.mobs.map(toMobInfo),
    party: raid.party,
    roundLogs: raid.roundLogs,
    tokensEarned: raid.tokensEarned,
  };
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function getTheme(themeId: string): ExpeditionTheme {
  const theme = EXPEDITION_THEMES_BY_ID.get(themeId);
  if (!theme) throw new AppError(404, 'Raid not found', 'NOT_FOUND');
  return theme;
}

const notInRaid = () => new AppError(404, 'You are not in a raid', 'NOT_IN_RAID');
const hasMovedOn = () => new AppError(409, 'The raid has moved on in the meantime', 'CONCURRENT_MODIFICATION');

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

/** Whoever has cleared a room can begin the same raid again a week after its start. */
function getOpensAt(raids: Pick<CompanionRaid, 'currentRoom' | 'startedAt'>[]): Date | null {
  const starts = raids.filter(({ currentRoom }) => currentRoom > 0).map(({ startedAt }) => startedAt.getTime());
  const opensAt = Math.max(...starts) + EXPEDITION_CONSTANTS.WEEKLY_COOLDOWN_MS;
  return opensAt > Date.now() ? new Date(opensAt) : null;
}

export async function getCompanionRaids(playerId: string): Promise<CompanionRaidOverview> {
  const [companions, raids, active] = await Promise.all([
    prisma.companion.findMany({ orderBy: { sortOrder: 'asc' } }),
    prisma.companionRaid.findMany({
      where: { playerId },
      select: { themeId: true, status: true, currentRoom: true, startedAt: true },
    }),
    prisma.companionRaid.findFirst({ where: { playerId, status: 'in_progress' } }),
  ]);

  return {
    companions: companions.map(({ sortOrder: _, ...companion }) => companion as CompanionData),
    themes: EXPEDITION_THEMES.map(({ id }) => {
      const raidsOfTheme = raids.filter(({ themeId }) => themeId === id);
      return {
        id,
        opensAt: getOpensAt(raidsOfTheme)?.toISOString() ?? null,
        timesCompleted: raidsOfTheme.filter(({ status }) => status === 'completed').length,
      };
    }),
    raid: active && toRaidData(toRaid(active)),
  };
}

// ---------------------------------------------------------------------------
// Party
// ---------------------------------------------------------------------------

/** What a member doesn't take along into another room. */
const AT_THE_DOOR = {
  isKnockedOut: false,
  roomDamage: 0,
  roomHealing: 0,
  activeEffects: [],
  threatValue: 0,
  tauntRoundsRemaining: 0,
} satisfies Partial<PartyMember>;

type MemberLimits = Pick<PartyMember, 'playerId' | 'username' | 'maxHp' | 'maxStamina' | 'maxMana'>;

function atFullStrength<Member extends MemberLimits>(member: Member) {
  return {
    ...member,
    ...AT_THE_DOOR,
    currentHp: member.maxHp,
    currentStamina: member.maxStamina,
    currentMana: member.maxMana,
    templateRound: 1,
  };
}

/** Everybody gets up after a cleared room and recovers a little, as in the raid of a guild. */
function afterRest(member: PartyMember): PartyMember {
  const recover = (current: number, max: number, share: number) => Math.min(current + Math.floor(max * share), max);
  return {
    ...member,
    ...AT_THE_DOOR,
    currentHp: recover(member.currentHp, member.maxHp, EXPEDITION_CONSTANTS.REST_HP_REGEN),
    currentStamina: recover(member.currentStamina, member.maxStamina, EXPEDITION_CONSTANTS.REST_STAMINA_REGEN),
    currentMana: recover(member.currentMana, member.maxMana, EXPEDITION_CONSTANTS.REST_MANA_REGEN),
  };
}

function getCompanionFighter(companion: Companion, member: PartyMember): RaidParticipant {
  return {
    playerId: companion.id,
    username: companion.name,
    stats: {
      hp: companion.hp,
      maxHp: companion.hp,
      attack: companion.damageMax,
      accuracy: companion.accuracy,
      defence: companion.defence,
      magicDefence: companion.magicDefence,
      dodge: companion.dodge,
      evasion: 0,
      damageMin: companion.damageMin,
      damageMax: companion.damageMax,
      speed: 0,
      critChance: companion.critChance,
      critDamage: companion.critDamage,
      damageType: companion.damageType as RaidParticipant['stats']['damageType'],
    },
    template: parseJsonArray<string>(companion.actions, 'companion.actions')
      .map((actionId, sortOrder) => ({ actionId, sortOrder })),
    actionDefinitions: BASE_ACTION_DEFINITIONS,
    hp: Math.min(member.currentHp, companion.hp),
    maxHp: companion.hp,
    stamina: member.currentStamina,
    maxStamina: companion.stamina,
    staminaRegenPerRound: companion.staminaRegen,
    mana: member.currentMana,
    maxMana: companion.mana,
    manaRegenPerRound: companion.manaRegen,
    templateRound: member.templateRound,
    activeEffects: member.activeEffects,
    healTargetPlayerId: null,
    availablePotions: [],
  };
}

/** The player with the gear, template and potions of this moment, and the companions with their current numbers. */
async function getFighters(
  playerId: string,
  standing: PartyMember[],
  numbers: GameNumbers,
): Promise<RaidParticipant[]> {
  const companions = await prisma.companion.findMany({ where: { id: { in: standing.map((m) => m.playerId) } } });

  const fighters = await Promise.all(standing.map(async (member) => {
    if (member.playerId === playerId) {
      const snapshot = await fetchCombatDataForSnapshot(playerId, numbers);
      return buildParticipantFromSnapshot({ ...member, player: { username: member.username ?? '' } }, snapshot, numbers);
    }
    const companion = companions.find(({ id }) => id === member.playerId);
    return companion && getCompanionFighter(companion, member);
  }));
  return fighters.filter((fighter) => fighter !== undefined);
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

export async function startCompanionRaid(
  playerId: string,
  themeId: string,
  companionIds: string[],
): Promise<{ raid: CompanionRaidData; turns: SpendTurnsResult; stateUpdates: StateUpdates }> {
  const theme = getTheme(themeId);
  const [player, hpState, companions, numbers] = await Promise.all([
    prisma.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { username: true, characterLevel: true, seasonId: true },
    }),
    getHpState(playerId),
    prisma.companion.findMany({ where: { id: { in: companionIds } }, orderBy: { sortOrder: 'asc' } }),
    getGameNumbers(),
  ]);

  if (companions.length !== companionIds.length) {
    throw new AppError(400, 'Unknown companion', 'INVALID_COMPANION');
  }
  const requiredLevel = getExpeditionLevelRequirement(numbers, theme.tier);
  if (player.characterLevel < requiredLevel) {
    throw new AppError(400, `Character level ${requiredLevel} required for this raid`, 'LEVEL_TOO_LOW');
  }
  if (hpState.isRecovering) {
    throw new AppError(400, 'Cannot start a raid while recovering', 'IS_RECOVERING');
  }

  const [{ maxHp, maxStamina, maxMana }, loadedTheme] = await Promise.all([
    fetchCombatDataForSnapshot(playerId, numbers),
    loadExpeditionTheme(theme, player.seasonId),
  ]);
  const rooms = generateExpeditionRooms(theme.tier - 1, loadedTheme);
  const party = [
    { playerId, username: player.username, maxHp, maxStamina, maxMana },
    ...companions.map(({ id, name, hp, stamina, mana }) => (
      { playerId: id, username: name, maxHp: hp, maxStamina: stamina, maxMana: mana }
    )),
  ].map((member) => ({ ...atFullStrength(member), totalDamage: 0, totalHealing: 0 }));
  const price = companions.reduce((sum, companion) => sum + companion.price, 0);

  return prisma.$transaction(async (tx) => {
    await lockPlayers(tx, playerId);

    const raids = await tx.companionRaid.findMany({
      where: { playerId, OR: [{ themeId }, { status: 'in_progress' }] },
      select: { status: true, currentRoom: true, startedAt: true },
    });
    if (raids.some(({ status }) => status === 'in_progress')) {
      throw new AppError(409, 'You are already in a raid', 'ALREADY_IN_RAID');
    }
    if (getOpensAt(raids)) {
      throw new AppError(400, 'This raid is closed for you until a week after its last start', 'RAID_CLOSED');
    }

    const { count } = await tx.player.updateMany({
      where: { id: playerId, gold: { gte: price } },
      data: { gold: { decrement: price } },
    });
    if (count === 0) throw new AppError(400, 'Not enough gold', 'INSUFFICIENT_GOLD');
    const turns = await spendPlayerTurnsTx(tx, playerId, numbers['EXPEDITION_CONSTANTS.SIGNUP_TURN_COST']);

    const raid = await tx.companionRaid.create({
      data: { playerId, themeId, rooms: toJson(rooms), mobs: toJson(rooms[0].mobs), party: toJson(party) },
    });
    const { gold } = await tx.player.findUniqueOrThrow({ where: { id: playerId }, select: { gold: true } });

    return { raid: toRaidData(toRaid(raid)), turns, stateUpdates: { gold } };
  });
}

// ---------------------------------------------------------------------------
// Fight
// ---------------------------------------------------------------------------

type FightOutcome = CompanionRaidFight['outcome'];

/** Where the raid stands after a fight. */
function getNextStep(
  raid: Raid,
  outcome: FightOutcome,
  fought: Pick<Raid, 'roundNumber' | 'mobs' | 'party'>,
): Pick<Raid, 'roundNumber' | 'mobs' | 'party'> & Partial<Raid> {
  if (outcome === 'undecided') return fought;

  const currentRoom = raid.currentRoom + 1;
  if (outcome === 'cleared' && currentRoom < raid.rooms.length) {
    return { currentRoom, roundNumber: 0, mobs: raid.rooms[currentRoom].mobs, party: fought.party.map(afterRest) };
  }
  if (outcome === 'lost' && raid.attempt < EXPEDITION_CONSTANTS.MAX_ATTEMPTS) {
    return {
      attempt: raid.attempt + 1,
      roundNumber: 0,
      mobs: raid.rooms[raid.currentRoom].mobs,
      party: fought.party.map(atFullStrength),
    };
  }
  return { ...fought, status: outcome === 'cleared' ? 'completed' : 'failed', completedAt: new Date() };
}

/** What clearing the current room brings: a share of what a guild gets for it, which is more if it was fought in one go. */
function getTokens({ rooms, currentRoom, themeId }: Raid, isInOneGo: boolean): number {
  const { tier } = getTheme(themeId);
  const roomTokens = getRoomTokens(rooms[currentRoom].roomType, tier);
  const bonus = isInOneGo ? Math.floor(roomTokens * EXPEDITION_CONSTANTS.AUTO_RESOLVE_TOKEN_BONUS_PERCENT) : 0;
  const isLastRoom = currentRoom === rooms.length - 1;
  const completion = isLastRoom ? getCompletionTokens(rooms.map(({ roomType }) => roomType), tier) : 0;
  return Math.round((roomTokens + bonus + completion) * EXPEDITION_CONSTANTS.COMPANION_TOKEN_SHARE);
}

/** Fights the next round in the current room, or all that it still takes. */
export async function fightCompanionRaid(
  playerId: string,
  orders: CompanionRaidOrders,
): Promise<CompanionRaidFight & { stateUpdates: StateUpdates }> {
  const row = await prisma.companionRaid.findFirst({
    where: { playerId, status: 'in_progress' },
    include: { player: { select: { seasonId: true } } },
  });
  if (!row) throw notInRaid();
  const { player, ...raidRow } = row;
  const raid = toRaid(raidRow);
  const { id, themeId, attempt, currentRoom, roundNumber } = raid;
  const isSeen = id === orders.id
    && attempt === orders.attempt
    && currentRoom === orders.currentRoom
    && roundNumber === orders.roundNumber;
  if (!isSeen) throw hasMovedOn();

  const standing = raid.party.filter((member) => !member.isKnockedOut);
  const numbers = await getGameNumbers();
  const [fighters, summonPool] = await Promise.all([
    getFighters(playerId, standing, numbers),
    buildSummonPool(themeId, player.seasonId),
  ]);

  const fight = fightRaidRounds({
    room: { ...raid.rooms[currentRoom], mobs: raid.mobs },
    participants: fighters.map((fighter) => ({
      ...fighter,
      targetMobId: orders.targetMobId ?? null,
      healTargetPlayerId: orders.healTargetId ?? null,
    })),
    threatTable: standing.map(({ playerId: memberId, threatValue, tauntRoundsRemaining }) => (
      { playerId: memberId, threat: threatValue, tauntRoundsRemaining }
    )),
    roundNumber,
    summonPool,
    numbers,
  }, orders.mode === 'room' ? EXPEDITION_CONSTANTS.AUTO_RESOLVE_MAX_ROUNDS - roundNumber : 1);

  const party = raid.party.map((member): PartyMember => {
    const fighter = fight.fighters.find((f) => f.playerId === member.playerId);
    if (!fighter) return member;
    const threat = fight.threatTable.find((entry) => entry.playerId === member.playerId);
    return {
      ...member,
      currentHp: fighter.hp,
      currentStamina: Math.floor(fighter.stamina),
      currentMana: Math.floor(fighter.mana),
      maxHp: fighter.maxHp,
      maxStamina: fighter.maxStamina,
      maxMana: fighter.maxMana,
      isKnockedOut: fighter.hp <= 0,
      totalDamage: member.totalDamage + fighter.damageDealt,
      totalHealing: member.totalHealing + fighter.healingDone,
      roomDamage: member.roomDamage + fighter.damageDealt,
      roomHealing: member.roomHealing + fighter.healingDone,
      activeEffects: fighter.activeEffects,
      threatValue: threat?.threat ?? 0,
      tauntRoundsRemaining: threat?.tauntRoundsRemaining ?? 0,
      templateRound: fighter.templateRound,
    };
  });

  let outcome: FightOutcome = 'undecided';
  if (fight.mobs.length === 0) outcome = 'cleared';
  // Only those who fought count: a companion whose row was deleted never falls
  else if (fight.fighters.every(({ hp }) => hp <= 0)) outcome = 'lost';
  else if (fight.roundNumber >= EXPEDITION_CONSTANTS.AUTO_RESOLVE_MAX_ROUNDS) outcome = 'lost';

  const tokensAwarded = outcome === 'cleared' ? getTokens(raid, orders.mode === 'room' && roundNumber === 0) : 0;
  const next: Raid = {
    ...raid,
    ...getNextStep(raid, outcome, { roundNumber: fight.roundNumber, mobs: fight.mobs, party }),
    roundLogs: [...(roundNumber > 0 ? raid.roundLogs : []), ...fight.roundLogs],
    tokensEarned: raid.tokensEarned + tokensAwarded,
  };

  const usedPotions = await prisma.$transaction(async (tx) => {
    await lockPlayers(tx, playerId);
    const { count } = await tx.companionRaid.updateMany({
      where: { id, status: 'in_progress', attempt, currentRoom, roundNumber },
      data: {
        status: next.status,
        attempt: next.attempt,
        currentRoom: next.currentRoom,
        roundNumber: next.roundNumber,
        mobs: toJson(next.mobs),
        party: toJson(next.party),
        // Nobody can open a raid again that has ended, and the log is by far the largest part of it
        roundLogs: next.status === 'in_progress' ? toJson(next.roundLogs) : [],
        tokensEarned: next.tokensEarned,
        completedAt: next.completedAt,
      },
    });
    if (count === 0) throw hasMovedOn();
    if (tokensAwarded > 0) {
      await tx.player.update({
        where: { id: playerId },
        data: { expeditionTokens: { increment: tokensAwarded } },
      });
    }
    return deductConsumedPotions(playerId, fight.fighters.flatMap((fighter) => fighter.potionsConsumed), tx);
  });

  await tryStep('kills', { playerId }, () => recordExpeditionKills(themeId, [playerId], fight.mobsMet, fight.mobs));

  return { raid: toRaidData(next), outcome, tokensAwarded, stateUpdates: await getPotionUpdates(playerId, usedPotions) };
}

async function getPotionUpdates(
  playerId: string,
  { fullyConsumedIds, partiallyConsumedIds }: Awaited<ReturnType<typeof deductConsumedPotions>>,
): Promise<StateUpdates> {
  if (fullyConsumedIds.length === 0 && partiallyConsumedIds.length === 0) return {};

  const [updated, { inventoryUsedSlots }] = await Promise.all([
    fetchItemDTOs(partiallyConsumedIds),
    fetchInventoryMeta(playerId),
  ]);
  return buildInventoryStateUpdates({ removed: fullyConsumedIds, updated, inventoryUsedSlots });
}

// ---------------------------------------------------------------------------
// Abandon
// ---------------------------------------------------------------------------

export async function abandonCompanionRaid(playerId: string, id: string): Promise<void> {
  const { count } = await prisma.companionRaid.updateMany({
    where: { id, playerId, status: 'in_progress' },
    data: { status: 'failed', completedAt: new Date(), roundLogs: [] },
  });
  if (count === 0) throw hasMovedOn();
}
