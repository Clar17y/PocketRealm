import { BASE_ACTION_DEFINITIONS, ALWAYS_AVAILABLE_ACTION_IDS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { prisma, type Prisma } from '@pocketrealm/database';
import {
  ENCOUNTER_SITE_CONSTANTS,
  makeEncounterMobId,
  parseEncounterMobSlot,
  type DamageType,
  type RaidRoundInput,
  type RaidParticipant,
  type RaidParticipantResult,
  type RaidThreatEntry,
  type ExpeditionMobState,
  type ExpeditionRoundLog,
  type GameNumbers,
  type ActionDefinition,
  type CombatPotion,
  type PotionConsumed,
  type RoomStrategyEntry,
  type EncounterMobSlot,
  type EncounterMobSnapshot,
  type EncounterPlayerState,
  type EncounterRoundSnapshot,
  type MobTelegraphEntry,
  type MobTemplate,
  type NextRoundView,
  type SpellAction,
} from '@pocketrealm/shared';
import {
  resolveRaidRound,
  buildEncounterRaidMob,
  buildPlayerCombatStats,
  getNextTemplateAction,
  initThreatTable,
  applyMobPrefix,
  applyMobEventModifiers,
  withMoveByHand,
} from '@pocketrealm/game-engine';
import { AppError } from '../middleware/errorHandler';
import { preparePlayerForCombat, applyGuildCombatModifiers } from './combatOrchestrationService';
import type { AttackSkill } from './combatStatsService';
import { handleCombatDefeat } from '../utils/routeHelpers';
import { lockEncounterSite, lockPlayers } from '../utils/rowLocks';
import { getInventoryState } from './inventoryService';
import { templateHasPotionActions, buildPotionPool } from './potionService';
import { getEquipmentStats } from './equipmentService';
import { getPlayerProgressionState } from './attributesService';
import {
  computeZoneModifiers,
  getActiveEventsForZone,
  getActiveWorldWideEvents,
} from './worldEventService';
import {
  getAllAliveMobsInRoom,
  parseEncounterSiteMobs,
} from './combat/helpers';
import { grantEncounterSiteChestRewardsTx, type EncounterSiteDefeatedPromotedRoleCounts } from './chestService';
import {
  applyEncounterRoleModifiers,
  resolveEncounterRoleActionTemplate,
  startAtRandomMove,
} from './encounterSiteMobRoleService';
import { storePendingLoot } from './pendingLootService';

/** Shared flee result shape used by both auto-resolve and manual combat. */
export interface FleeResult {
  outcome: string;
  remainingHp: number;
  goldLost: number;
  isRecovering: boolean;
  recoveryCost: number | null;
}

/** Snapshot of initial mob state for activity logs and return values. */
export function toInitialMobSnapshot(mobs: ExpeditionMobState[]): EncounterMobSnapshot[] {
  return mobs.map(m => ({
    mobId: m.id,
    slot: parseEncounterMobSlot(m.id) ?? 0,
    name: m.name,
    prefix: m.prefix,
    role: m.role ?? 'trash',
    hp: m.hp,
    maxHp: m.maxHp,
  }));
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RoundSnapshot = EncounterRoundSnapshot;

export type CombatSkillContribution = Record<AttackSkill, number>;

export interface EncounterRoomCombatResult {
  outcome: 'cleared' | 'defeated';
  roundsResolved: number;
  rounds: RoundSnapshot[];
  damageByScalingStat: CombatSkillContribution;
  resourceCostByScalingStat: CombatSkillContribution;
  playerHpAfter: number;
  playerStaminaAfter: number;
  playerManaAfter: number;
  mobResults: { mobId: string; alive: boolean; hpRemaining: number }[];
  potionsConsumed: PotionConsumed[];
}

export interface EncounterSiteXpContributions {
  damageByScalingStat: CombatSkillContribution;
  resourceCostByScalingStat: CombatSkillContribution;
}

export function createEncounterSiteXpContributions(): EncounterSiteXpContributions {
  return {
    damageByScalingStat: { melee: 0, ranged: 0, magic: 0 },
    resourceCostByScalingStat: { melee: 0, ranged: 0, magic: 0 },
  };
}

function resolveActionXpSkill(action: ActionDefinition, fallbackSkill: AttackSkill): AttackSkill {
  const scalingStat = action.scalingStat ?? 'weapon';
  return scalingStat === 'weapon' ? fallbackSkill : scalingStat;
}

function resolveEncounterSiteAction(
  actionId: string,
  actionDefinitions: Record<string, ActionDefinition>,
): ActionDefinition | undefined {
  return actionDefinitions[actionId] ?? BASE_ACTION_DEFINITIONS[actionId];
}

export function accumulateEncounterSiteXpContribution(
  contributions: EncounterSiteXpContributions,
  participantResult: RaidParticipantResult | undefined,
  actionDefinitions: Record<string, ActionDefinition>,
  fallbackSkill: AttackSkill,
): void {
  if (!participantResult) return;

  const action = resolveEncounterSiteAction(participantResult.actionId, actionDefinitions);
  if (!action) return;

  const xpSkill = resolveActionXpSkill(action, fallbackSkill);
  if (participantResult.damageDealt > 0) {
    contributions.damageByScalingStat[xpSkill] += participantResult.damageDealt;
  }

  if (!participantResult.wasExhausted) {
    const resourceCost = action.cost.stamina + action.cost.mana;
    if (resourceCost > 0) {
      contributions.resourceCostByScalingStat[xpSkill] += resourceCost;
    }
  }
}

export function accumulateEncounterSiteEffectTickXpContributions(
  contributions: EncounterSiteXpContributions,
  effectTicks: ExpeditionRoundLog['phases']['effectTicks'],
): void {
  for (const tick of effectTicks) {
    if (tick.targetType !== 'mob' || tick.damage <= 0 || !tick.sourceScalingStat) {
      continue;
    }

    contributions.damageByScalingStat[tick.sourceScalingStat] += tick.damage;
  }
}

// ---------------------------------------------------------------------------
// Pure combat loop (testable without DB)
// ---------------------------------------------------------------------------

/** A fight between one player and the monsters of a room, as it stands between two rounds. Can be kept as JSON. */
export interface EncounterFight {
  participant: RaidParticipant;
  /** All monsters. Those that have fallen stay in the list with 0 HP. */
  mobs: ExpeditionMobState[];
  threatTable: RaidThreatEntry[];
  round: number;
  potionsConsumed: PotionConsumed[];
  xpContributions: EncounterSiteXpContributions;
}

export function beginEncounterFight(participant: RaidParticipant, mobs: ExpeditionMobState[]): EncounterFight {
  return {
    participant,
    mobs,
    threatTable: initThreatTable([participant.playerId]),
    round: 0,
    potionsConsumed: [],
    xpContributions: createEncounterSiteXpContributions(),
  };
}

/** How a fight stands. Monsters that are still there after the last round have won it. */
export function getEncounterFightOutcome(
  fight: EncounterFight,
  maxRounds: number = ENCOUNTER_SITE_CONSTANTS.AUTO_RESOLVE_MAX_ROUNDS,
): 'ongoing' | 'cleared' | 'defeated' {
  if (fight.mobs.every(mob => mob.hp <= 0)) return 'cleared';
  return fight.participant.hp <= 0 || fight.round >= maxRounds ? 'defeated' : 'ongoing';
}

/** Plays the next round of a fight, which goes on from there. */
export function playEncounterRound(
  fight: EncounterFight,
  numbers: GameNumbers,
  fallbackAttackSkill: AttackSkill,
): RoundSnapshot {
  fight.round++;
  const input: RaidRoundInput = {
    mobs: fight.mobs.filter(mob => mob.hp > 0),
    participants: [fight.participant],
    threatTable: fight.threatTable,
    roundNumber: fight.round,
    numbers,
    splashCascade: true,
    counterStaggers: true,
  };

  const result = resolveRaidRound(input, undefined, 'pve_open_world');

  const pr = result.participantResults[0];
  if (pr) {
    accumulateEncounterSiteXpContribution(
      fight.xpContributions,
      pr,
      fight.participant.actionDefinitions,
      fallbackAttackSkill,
    );
    accumulateEncounterSiteEffectTickXpContributions(
      fight.xpContributions,
      result.roundLog.phases.effectTicks,
    );
    const availablePotions = [...fight.participant.availablePotions];
    for (const consumed of pr.potionsConsumed) {
      const idx = availablePotions.findIndex(pot => pot.templateId === consumed.templateId);
      if (idx >= 0) availablePotions.splice(idx, 1);
    }
    fight.potionsConsumed.push(...pr.potionsConsumed);
    fight.participant = {
      ...fight.participant,
      hp: pr.hpAfter,
      stamina: pr.staminaAfter,
      mana: pr.manaAfter,
      templateRound: pr.templateRoundAfter,
      activeEffects: pr.activeEffectsAfter,
      availablePotions,
    };
  }

  // The result has only the monsters that are still alive
  const survivors = new Map(result.mobsAfter.map(mob => [mob.id, mob]));
  fight.mobs = fight.mobs.map(mob => survivors.get(mob.id) ?? { ...mob, hp: 0, activeEffects: [] });
  fight.threatTable = result.threatTableAfter;

  return {
    roundNumber: fight.round,
    log: result.roundLog,
    mobStates: fight.mobs.map(mob => ({
      slot: parseEncounterMobSlot(mob.id) ?? 0,
      hp: mob.hp,
      maxHp: mob.maxHp,
      alive: mob.hp > 0,
      activeEffects: mob.activeEffects,
    })),
    playerState: toPlayerState(fight.participant),
  };
}

export function toPlayerState(participant: RaidParticipant): EncounterPlayerState {
  const { hp, maxHp, stamina, maxStamina, mana, maxMana, activeEffects } = participant;
  return { hp, maxHp, stamina, maxStamina, mana, maxMana, activeEffects };
}

/** A fight that its player can lead by hand, with what its end needs */
export interface RoomFight extends EncounterFight {
  initialMobs: EncounterMobSnapshot[];
  /** Attacks announced for the first round */
  telegraphs: MobTelegraphEntry[];
  rounds: RoundSnapshot[];
  /** The player has made a decision of their own in this fight, so it pays no bonus. */
  byHand: boolean;
  attackSkill: AttackSkill;
  guildXpBoost: number;
  turnCost: number;
}

/**
 * What a template does. Another text in the middle of a fight is a decision of the player's own.
 * Whoever saves a template again without a change gets new ids for its parts, and still plays the same one.
 */
export function toTemplateText(template: RaidParticipant['template']): string {
  return JSON.stringify(template, (key, value: unknown) => (key === 'id' ? undefined : value));
}

/** A player's decision for one round. What they leave out is up to their template. */
export interface RoundChoice {
  action?: string;
  targetMobSlot?: number;
}

/** Plays the next round as the player has decided. */
export function playChosenRound(
  fight: RoomFight,
  { action, targetMobSlot }: RoundChoice,
  numbers: GameNumbers,
): RoundSnapshot {
  const { participant } = fight;
  if (action !== undefined && !Object.hasOwn(participant.actionDefinitions, action)) {
    throw new AppError(400, 'You do not know this move', 'UNKNOWN_ACTION');
  }

  fight.byHand ||= action !== undefined || targetMobSlot !== undefined;
  fight.participant = {
    ...(action === undefined ? participant : withMoveByHand(participant, action)),
    targetMobId: targetMobSlot === undefined ? null : makeEncounterMobId(targetMobSlot),
  };
  const round = playEncounterRound(fight, numbers, fight.attackSkill);
  fight.participant = { ...fight.participant, template: participant.template, targetMobId: null };
  return round;
}

/** What the player can go by when they decide on the next round. */
export function viewNextRound({ participant, mobs, round, byHand }: RoomFight): NextRoundView {
  const potions: NextRoundView['potions'] = {};
  for (const { potionType } of participant.availablePotions) potions[potionType] = (potions[potionType] ?? 0) + 1;
  return { byHand, nextAction: getNextTemplateAction(participant, mobs, round + 1), potions };
}

/** Lets the template play until the fight is over. */
export function playOutEncounterFight(
  fight: EncounterFight,
  numbers: GameNumbers,
  fallbackAttackSkill: AttackSkill,
  maxRounds?: number,
): RoundSnapshot[] {
  const rounds: RoundSnapshot[] = [];
  while (getEncounterFightOutcome(fight, maxRounds) === 'ongoing') {
    rounds.push(playEncounterRound(fight, numbers, fallbackAttackSkill));
  }
  return rounds;
}

/**
 * Run the encounter site combat loop in memory.
 * Takes a pre-built RaidParticipant and mobs, returns the full combat result.
 */
export function resolveEncounterRoomCombat(
  participant: RaidParticipant,
  mobs: ExpeditionMobState[],
  numbers: GameNumbers,
  maxRounds?: number,
  fallbackAttackSkill: AttackSkill = 'melee',
): EncounterRoomCombatResult {
  const fight = beginEncounterFight(participant, mobs);
  const rounds = playOutEncounterFight(fight, numbers, fallbackAttackSkill, maxRounds);

  return {
    outcome: getEncounterFightOutcome(fight, maxRounds) === 'cleared' ? 'cleared' : 'defeated',
    roundsResolved: fight.round,
    rounds,
    ...fight.xpContributions,
    playerHpAfter: fight.participant.hp,
    playerStaminaAfter: fight.participant.stamina,
    playerManaAfter: fight.participant.mana,
    mobResults: fight.mobs.map(mob => ({ mobId: mob.id, alive: mob.hp > 0, hpRemaining: mob.hp })),
    potionsConsumed: fight.potionsConsumed,
  };
}

/** Count player and mob hits from encounter site round logs for durability degradation. */
export function countEncounterSiteHits(roundLogs: ExpeditionRoundLog[]): { playerHitsLanded: number; mobHitsLanded: number } {
  let playerHitsLanded = 0;
  let mobHitsLanded = 0;
  for (const log of roundLogs) {
    for (const action of log.phases.playerAttacks) {
      if ('hit' in action && action.hit) {
        playerHitsLanded++;
        if ('splashCascade' in action && action.splashCascade) {
          for (const splash of action.splashCascade) {
            if (splash.hit) playerHitsLanded++;
          }
        }
      }
    }
    for (const mobAction of log.phases.mobActions) {
      for (const target of mobAction.targets) {
        if (!target.dodged && target.damageTaken > 0) mobHitsLanded++;
      }
    }
  }
  return { playerHitsLanded, mobHitsLanded };
}

export type EncounterSiteChestRewards = Awaited<ReturnType<typeof grantEncounterSiteChestRewardsTx>>;

export async function storeEncounterChestOverflow(
  playerId: string,
  completionRewards: EncounterSiteChestRewards | null,
): Promise<string | null> {
  if (!completionRewards || completionRewards.overflow.length === 0) return null;
  return storePendingLoot(playerId, completionRewards.overflow);
}

export function countDefeatedPromotedEncounterRoles(
  mobs: readonly EncounterMobSlot[],
): EncounterSiteDefeatedPromotedRoleCounts {
  const counts: EncounterSiteDefeatedPromotedRoleCounts = {};
  for (const mob of mobs) {
    if (mob.status !== 'defeated') continue;
    if (mob.role === 'elite') counts.elite = (counts.elite ?? 0) + 1;
    if (mob.role === 'mini_boss') counts.mini_boss = (counts.mini_boss ?? 0) + 1;
  }
  return counts;
}

// ---------------------------------------------------------------------------
// Shared private helpers
// ---------------------------------------------------------------------------

const SITE_UNAVAILABLE = 'ENCOUNTER_SITE_UNAVAILABLE';
export const siteUnavailable = () => new AppError(409, 'Encounter site is no longer available', SITE_UNAVAILABLE);

/** Whether a fight was refused because its room has ended in another request. */
export function isSiteUnavailable(error: unknown): boolean {
  return error instanceof AppError && error.code === SITE_UNAVAILABLE;
}

/**
 * Advance to the first room with alive mobs after decay.
 * If the current room is already populated, returns it immediately.
 * Otherwise scans forward and persists the new currentRoom to the DB.
 */
export async function advanceToFirstAliveRoom(
  site: { id: string; currentRoom: number },
  decayedMobs: EncounterMobSlot[],
  totalRooms: number,
): Promise<{ currentRoom: number; roomMobs: EncounterMobSlot[] } | null> {
  const roomMobs = getAllAliveMobsInRoom(decayedMobs, site.currentRoom);
  if (roomMobs.length > 0) return { currentRoom: site.currentRoom, roomMobs };

  for (let r = site.currentRoom + 1; r <= totalRooms; r++) {
    const candidate = getAllAliveMobsInRoom(decayedMobs, r);
    if (candidate.length > 0) {
      // A fight that has ended since the site was read has moved it on. This must not lead back into a room that is done.
      const { count } = await prisma.encounterSite.updateMany({
        where: { id: site.id, currentRoom: site.currentRoom },
        data: { currentRoom: r },
      });
      if (count === 0) throw siteUnavailable();
      return { currentRoom: r, roomMobs: candidate };
    }
  }
  // All remaining rooms have decayed — callers should auto-clear
  return null;
}

/**
 * The site at the moment when the end of this room is saved. The player and the site are held from here on, because the
 * same room can end on another server at the same time. Then only the first end counts, and the second one is refused at
 * no cost.
 */
export async function lockFoughtRoom(tx: Prisma.TransactionClient, playerId: string, siteId: string, room: number) {
  await lockPlayers(tx, playerId);
  await lockEncounterSite(tx, siteId);
  const site = await tx.encounterSite.findFirst({
    where: { id: siteId, playerId },
    select: {
      mobFamilyId: true, zoneId: true, discoveredAt: true, mobs: true,
      currentRoom: true, totalRooms: true, roomStrategy: true,
    },
  });
  if (site?.currentRoom !== room) throw siteUnavailable();
  const { roomStrategy } = site;
  return { ...site, roomStrategy: (Array.isArray(roomStrategy) ? roomStrategy : []) as unknown as RoomStrategyEntry[] };
}

/** The rooms that the player's template has won alone. Only they earn the bonus of the chest. */
export function countAutoResolvedRooms(roomStrategy: readonly RoomStrategyEntry[]): number {
  return roomStrategy.filter(({ mode }) => mode === 'auto').length;
}

/**
 * Handle the case where all remaining rooms have decayed: delete the encounter
 * site, grant chest rewards, and clear the player lockout.
 */
export async function handleDecayedSiteClearance(
  playerId: string,
  siteId: string,
  room: number,
): Promise<{ completionRewards: EncounterSiteChestRewards; pendingLootSessionId: string | null }> {
  const { availableSlots } = await getInventoryState(playerId);
  const completionRewards = await prisma.$transaction(async (tx) => {
    const site = await lockFoughtRoom(tx, playerId, siteId, room);
    const rewards = await grantEncounterSiteChestRewardsTx(tx, {
      playerId,
      mobFamilyId: site.mobFamilyId,
      totalRooms: site.totalRooms,
      autoResolvedBonusRooms: countAutoResolvedRooms(site.roomStrategy),
      zoneId: site.zoneId,
      defeatedPromotedRoleCounts: countDefeatedPromotedEncounterRoles(parseEncounterSiteMobs(site.mobs)),
      availableSlots,
    });
    await tx.encounterSite.deleteMany({ where: { id: siteId, playerId } });
    await tx.player.update({ where: { id: playerId }, data: { activeEncounterSiteId: null } });
    return rewards;
  });
  return {
    completionRewards,
    pendingLootSessionId: await storeEncounterChestOverflow(playerId, completionRewards),
  };
}

/**
 * Load mob templates for a set of encounter mob slots, apply zone event
 * modifiers, and convert them to ExpeditionMobState[] via buildEncounterRaidMob.
 */
export async function loadRoomMobsAsRaidState(
  playerId: string,
  roomMobs: EncounterMobSlot[],
  zoneId: string,
  mobFamilyId: string,
  mobFamilyName: string | null = null,
): Promise<{ mobs: ExpeditionMobState[]; mobXpByEncounterMobId: Record<string, number> }> {
  const mobTemplateIds = [...new Set(roomMobs.map(m => m.mobTemplateId))];

  const mobXpByEncounterMobId: Record<string, number> = {};

  const [mobTemplateRows, cachedZoneEvents, cachedWorldEvents] = await Promise.all([
    prisma.mobTemplate.findMany({
      where: { id: { in: mobTemplateIds } },
      select: ENCOUNTER_MOB_SELECT,
    }),
    getActiveEventsForZone(zoneId, playerId),
    getActiveWorldWideEvents(),
  ]);
  const mobTemplateById = new Map(mobTemplateRows.map(t => [t.id, toEncounterMobTemplate(t)]));
  const zoneModifiers = computeZoneModifiers(cachedZoneEvents, cachedWorldEvents, { mobFamilyId });

  const expeditionMobs: ExpeditionMobState[] = [];
  for (const slot of roomMobs) {
    const template = mobTemplateById.get(slot.mobTemplateId);
    if (!template) continue;
    const prefixedTemplate = applyMobPrefix(template, slot.prefix);
    const zoneModifiedTemplate = applyMobEventModifiers(prefixedTemplate, zoneModifiers);
    const { mob, xpReward } = toRoomMob(zoneModifiedTemplate, slot, mobFamilyName);
    mobXpByEncounterMobId[mob.id] = xpReward;
    expeditionMobs.push(withRandomStart(mob));
  }
  return { mobs: expeditionMobs, mobXpByEncounterMobId };
}

/** The monster at the beginning of a fight, where it starts anywhere in its moves. */
export function withRandomStart(mob: ExpeditionMobState): ExpeditionMobState {
  return { ...mob, actionTemplate: startAtRandomMove(mob.actionTemplate, mob.role ?? 'trash') };
}

/** Gives a monster the strength and the moves of its role in the room. */
export function toRoomMob(
  template: MobTemplate,
  slot: Pick<EncounterMobSlot, 'slot' | 'role' | 'prefix'>,
  mobFamilyName: string | null,
): { mob: ExpeditionMobState; xpReward: number } {
  const roleModifiedTemplate = applyEncounterRoleModifiers(template, slot.role);
  const mob = buildEncounterRaidMob(slot, {
    ...roleModifiedTemplate,
    actionTemplate: resolveEncounterRoleActionTemplate({
      role: slot.role,
      damageType: roleModifiedTemplate.damageType,
      familyName: mobFamilyName,
      mobName: roleModifiedTemplate.name,
    }),
  });
  return { mob, xpReward: roleModifiedTemplate.xpReward };
}

export const ENCOUNTER_MOB_SELECT = {
  id: true,
  name: true,
  zoneId: true,
  level: true,
  hp: true,
  accuracy: true,
  defence: true,
  magicDefence: true,
  evasion: true,
  damageMin: true,
  damageMax: true,
  damageType: true,
  xpReward: true,
  encounterWeight: true,
  spellPattern: true,
} as const satisfies Prisma.MobTemplateSelect;

export function toEncounterMobTemplate(row: {
  id: string;
  name: string;
  zoneId: string;
  level: number;
  hp: number;
  accuracy: number;
  defence: number;
  magicDefence: number;
  evasion: number;
  damageMin: number;
  damageMax: number;
  damageType: string;
  xpReward: number;
  encounterWeight: number;
  spellPattern: unknown;
}): MobTemplate {
  return {
    ...row,
    damageType: toDamageType(row.damageType),
    spellPattern: toSpellPattern(row.spellPattern),
  };
}

function toDamageType(value: string): DamageType {
  return value === 'magic' ? 'magic' : 'physical';
}

function toSpellPattern(value: unknown): SpellAction[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isSpellAction);
}

function isSpellAction(value: unknown): value is SpellAction {
  if (!value || typeof value !== 'object') return false;
  const spell = value as {
    round?: unknown;
    name?: unknown;
  };
  return typeof spell.round === 'number' && typeof spell.name === 'string';
}

/**
 * Handle player defeat: fetch progression, call handleCombatDefeat, and
 * reshape the result into the flat fleeResult/respawnedTo structure used
 * by both auto-resolve and manual combat responses.
 */
export async function handleEncounterDefeat(
  playerId: string,
  maxHp: number,
): Promise<{
  fleeResult: FleeResult | null;
  respawnedTo: { townId: string; townName: string } | null;
}> {
  const progression = await getPlayerProgressionState(playerId);
  const defeatResult = await handleCombatDefeat(playerId, {
    evasionLevel: progression.attributes.evasion,
    mobLevel: 1, // encounter site mobs don't have a single level; use 1 as fallback
    maxHp,
  });
  const fleeResult: FleeResult | null = defeatResult.fleeResult
    ? {
        outcome: defeatResult.fleeResult.outcome,
        remainingHp: defeatResult.fleeResult.remainingHp,
        goldLost: defeatResult.fleeResult.goldLost,
        isRecovering: defeatResult.fleeResult.outcome === 'knockout',
        recoveryCost: defeatResult.fleeResult.recoveryCost,
      }
    : null;
  return { fleeResult, respawnedTo: defeatResult.respawnedTo };
}

export function computeDefeatedMobXp(
  defeatedMobIds: Set<string>,
  roomMobs: EncounterMobSlot[],
  mobXpByEncounterMobId: Record<string, number>,
): number {
  let totalXp = 0;
  for (const slot of roomMobs) {
    const mobId = makeEncounterMobId(slot.slot);
    if (!defeatedMobIds.has(mobId)) continue;
    const xp = mobXpByEncounterMobId[mobId];
    if (xp === undefined) continue;
    totalXp += xp;
  }
  return totalXp;
}

export function markEncounterRoomMobsDefeated(
  mobs: EncounterMobSlot[],
  currentRoom: number,
  defeatedSlots: Iterable<number>,
): EncounterMobSlot[] {
  const newlyDefeatedMobs: EncounterMobSlot[] = [];

  for (const slot of new Set(defeatedSlots)) {
    const target = mobs.find(m => m.slot === slot && (m.room ?? 1) === currentRoom);
    if (!target || target.status !== 'alive') continue;

    newlyDefeatedMobs.push({ ...target });
    target.status = 'defeated';
  }

  return newlyDefeatedMobs;
}

// ---------------------------------------------------------------------------
// Build RaidParticipant from player data (mirrors buildRaidParticipant in expeditionService)
// ---------------------------------------------------------------------------

export async function buildParticipantForEncounterSite(
  playerId: string,
  username: string,
  currentHp: number,
  maxHp: number,
  numbers: GameNumbers,
): Promise<{ participant: RaidParticipant; attackSkill: AttackSkill; guildXpBoost: number }> {
  const [equipStats, progression] = await Promise.all([
    getEquipmentStats(playerId),
    getPlayerProgressionState(playerId),
  ]);

  const prep = await preparePlayerForCombat(playerId, {
    maxHp,
    preloaded: { equipmentStats: equipStats, progression },
  });

  const stats = buildPlayerCombatStats(
    currentHp,
    maxHp,
    { attackStyle: prep.attackSkill, skillLevel: prep.attackLevel, attributes: prep.progression.attributes },
    prep.equipmentStats,
    numbers,
  );
  applyGuildCombatModifiers(stats, prep.guildMods);

  // Include unlocked actions + template-referenced actions
  const unlockedSet = new Set(prep.unlockedActions);
  const filteredActions: Record<string, ActionDefinition> = {};
  for (const [id, def] of Object.entries(BASE_ACTION_DEFINITIONS)) {
    if (ALWAYS_AVAILABLE_ACTION_IDS.has(id) || unlockedSet.has(id)) {
      filteredActions[id] = def;
    }
  }
  for (const slot of prep.playerTemplate) {
    for (const actionId of [slot.actionId, slot.thenActionId]) {
      if (actionId && !filteredActions[actionId] && BASE_ACTION_DEFINITIONS[actionId]) {
        filteredActions[actionId] = BASE_ACTION_DEFINITIONS[actionId]!;
      }
    }
  }

  const availablePotions: CombatPotion[] = templateHasPotionActions(prep.playerTemplate)
    ? await buildPotionPool(playerId, maxHp)
    : [];

  const participant: RaidParticipant = {
    playerId,
    username,
    targetMobId: null,
    healTargetPlayerId: null,
    stats,
    template: prep.playerTemplate,
    actionDefinitions: filteredActions,
    hp: currentHp,
    maxHp,
    stamina: prep.resources.stamina,
    maxStamina: prep.resources.maxStamina,
    staminaRegenPerRound: prep.resources.staminaRegenPerRound,
    mana: prep.resources.mana,
    maxMana: prep.resources.maxMana,
    manaRegenPerRound: prep.resources.manaRegenPerRound,
    templateRound: 1,
    activeEffects: [],
    availablePotions,
  };
  return { participant, attackSkill: prep.attackSkill, guildXpBoost: prep.guildMods.xpBoost };
}
