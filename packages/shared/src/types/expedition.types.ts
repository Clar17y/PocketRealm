import type { GameNumbers } from '../constants/gameNumbers';
import type { BossActiveEffect } from './worldEvent.types';
import type { BossTargetMode, BossTemplateAction } from './bossTemplate.types';
import type { CombatantStats, CombatPotion, PotionConsumed } from './combat.types';
import type { ActionDefinition, CombatTemplateSlotData } from './combatAction.types';
import type { EncounterMobRole } from './encounter.types';
import type { ItemStats } from './item.types';

// --- Expedition Status ---

export type ExpeditionStatus = 'recruiting' | 'in_progress' | 'completed' | 'failed';
export type ExpeditionRoomType = 'trash' | 'elite' | 'mini_boss' | 'event' | 'final_boss';

// --- Cooldown Info ---

export interface ExpeditionCooldownInfo {
  weeklyCooldowns: Record<number, string | null>;
  betweenCooldown: string | null;
  hasActiveExpedition: boolean;
}

// --- Room & Mob Definitions ---

export interface ExpeditionMobState {
  id: string;
  mobTemplateId: string;
  name: string;
  prefix: string | null;
  role?: EncounterMobRole;
  hp: number;
  maxHp: number;
  stats: CombatantStats;
  actionTemplate: BossTemplateAction[];
  activeEffects: BossActiveEffect[];
  phaseTemplates?: { hpThreshold: number; template: BossTemplateAction[] }[];
}

export interface ExpeditionRoomDefinition {
  roomIndex: number;
  roomType: ExpeditionRoomType;
  mobs: ExpeditionMobState[];
  environmentalDotPercent?: number;
}

// --- Raid Round Engine Types ---

export interface RaidRoundInput {
  mobs: ExpeditionMobState[];
  participants: RaidParticipant[];
  threatTable: RaidThreatEntry[];
  roundNumber: number;
  numbers: GameNumbers;
  environmentalDotPercent?: number;
  summonPool?: ExpeditionMobState[];
  splashCascade?: boolean;
  /** Counter or Ward against an announced attack also costs the monster its next move. */
  counterStaggers?: boolean;
}

export interface RaidParticipant {
  playerId: string;
  username?: string;
  targetMobId?: string | null;
  stats: CombatantStats;
  template: Omit<CombatTemplateSlotData, 'id'>[];
  actionDefinitions: Record<string, ActionDefinition>;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  staminaRegenPerRound: number;
  mana: number;
  maxMana: number;
  manaRegenPerRound: number;
  templateRound: number;
  activeEffects: BossActiveEffect[];
  healTargetPlayerId: string | null;
  availablePotions: CombatPotion[];
  /** The bonuses of raid sets that act during a round. The numbers above already include the others. */
  setBonuses?: Pick<ExpeditionSetBonuses, 'counterTaunts' | 'doubleHitPercent' | 'healSplashPercent'>;
}

export interface RaidThreatEntry {
  playerId: string;
  threat: number;
  tauntRoundsRemaining: number;
}

export interface MobActionResult {
  mobId: string;
  actionId: string;
  targetMode: BossTargetMode;
  targetPlayerIds: string[];
  damageDealt: number;
  healingDone: number;
}

export interface RaidParticipantResult {
  playerId: string;
  actionId: string;
  targetMobId: string | null;
  wasExhausted: boolean;
  damageDealt: number;
  healingDone: number;
  damageTaken: number;
  hpAfter: number;
  staminaAfter: number;
  manaAfter: number;
  templateRoundAfter: number;
  isDead: boolean;
  hit: boolean;
  isCritical: boolean;
  activeEffectsAfter: BossActiveEffect[];
  potionsConsumed: PotionConsumed[];
}

export interface RaidRoundResult {
  mobsAfter: ExpeditionMobState[];
  participantResults: RaidParticipantResult[];
  mobActionResults: MobActionResult[];
  threatTableAfter: RaidThreatEntry[];
  roomCleared: boolean;
  allPlayersDead: boolean;
  roundLog: ExpeditionRoundLog;
  allPotionsConsumed: PotionConsumed[];
}

// --- Expedition Data (API responses) ---

export interface ExpeditionMobInfo {
  id: string;
  name: string;
  prefix: string | null;
  role?: EncounterMobRole;
  hp: number;
  maxHp: number;
  activeEffects: BossActiveEffect[];
}

export interface ExpeditionAttemptLog {
  attempt: number;
  roomReached: number;
  roundLogs: ExpeditionRoundLog[];
  participants?: Array<{
    playerId: string;
    username?: string;
    totalDamage: number;
    totalHealing: number;
  }>;
}

export interface ExpeditionData {
  id: string;
  guildId: string;
  tier: number;
  status: ExpeditionStatus;
  currentRoom: number;
  totalRooms: number;
  currentRoomType: ExpeditionRoomType | null;
  roundNumber: number;
  nextRoundAt: string | null;
  startedAt: string;
  completedAt: string | null;
  launchedBy: string;
  launchedByUsername?: string;
  wipeCount: number;
  attemptNumber: number;
  participantCount: number;
  mobsRemaining: number;
  currentRoomMobs: ExpeditionMobInfo[];
  roundLogs: ExpeditionRoundLog[];
  attemptLogs: ExpeditionAttemptLog[];
  themeId?: string | null;
  themeName?: string | null;
}

export interface ExpeditionMemberData {
  playerId: string;
  username?: string;
  currentHp: number;
  currentStamina: number;
  currentMana: number;
  maxHp: number;
  maxStamina: number;
  maxMana: number;
  isKnockedOut: boolean;
  totalDamage: number;
  totalHealing: number;
  roomDamage: number;
  roomHealing: number;
  targetMobId: string | null;
  activeEffects: BossActiveEffect[];
  healTargetPlayerId: string | null;
  threatValue: number;
  tokensEarned: number;
  signedUpAt: string;
}

/** What every member of a raid party has, a hired companion too. */
export type RaidMemberData = Omit<
  ExpeditionMemberData,
  'targetMobId' | 'healTargetPlayerId' | 'tokensEarned' | 'signedUpAt'
>;

// --- Round Log (detailed action-level breakdown) ---

export interface SplashCascadeAttempt {
  /** Missing in the logs of fights before January 2027. */
  targetMobId?: string;
  targetMobName: string;
  hitChance: number;
  hitRollValue: number;
  attackerHitScore: number;
  defenderAvoidScore: number;
  hit: boolean;
  crit?: boolean;
  damageRoll?: number;
  totalDamage?: number;
}

export interface PlayerAttackEntry {
  entryType?: 'attack';
  playerId: string;
  username: string;
  actionId: string;
  actionLabel: string;
  targetMobId: string | null;
  targetMobName: string | null;
  /** The hit roll. The second hit of the Sharpshooter set has none. */
  hitChance?: number;
  hitRollValue?: number;
  attackerHitScore?: number;
  defenderAvoidScore?: number;
  hit: boolean;
  crit: boolean;
  damageRoll?: number;
  totalDamage?: number;
  staminaCost: number;
  manaCost: number;
  /** Splash cascade chain — present when the attack missed its primary target and cascaded to others. */
  splashCascade?: SplashCascadeAttempt[];
}

export type ExhaustedActionReason =
  | 'stamina'
  | 'mana'
  | 'stamina_and_mana'
  | 'invalid_action';

export interface ExhaustedActionEntry {
  entryType: 'exhausted';
  playerId: string;
  username: string;
  intendedActionId: string;
  intendedActionLabel: string;
  fallbackActionId: string;
  fallbackActionLabel: string;
  reason: ExhaustedActionReason;
}

export interface DefensiveActionEntry {
  entryType: 'defensive';
  playerId: string;
  username: string;
  actionId: string;
  actionLabel: string;
}

export type PlayerRoundActionEntry = PlayerAttackEntry | ExhaustedActionEntry | DefensiveActionEntry;

export interface MobActionLogEntry {
  mobId: string;
  mobName: string;
  actionId: string;
  actionLabel: string;
  targetMode: 'single_target' | 'aoe';
  wasTelegraphed: boolean;
  targets: {
    playerId: string;
    username: string;
    damageTaken: number;
    blocked: boolean;
    dodged: boolean;
    /** The player dodged an attack that always hits, so it only did a part of its damage. */
    glanced?: boolean;
    knockedOut: boolean;
    hitChance?: number;
    hitRollValue?: number;
    mobHitScore?: number;
    playerAvoidScore?: number;
    damageRoll?: number;
  }[];
}

export interface HealingEntry {
  playerId: string;
  username: string;
  actionLabel: string;
  amountHealed: number;
  targetPlayerId: string;
  targetUsername: string;
}

export interface RoundOutcomeEntry {
  mobsAlive: number;
  mobsKilled: number;
  playersAlive: number;
  playersKnockedOut: number;
  roomCleared: boolean;
  wipe: boolean;
}

export interface MobTelegraphEntry {
  mobId: string;
  mobName: string;
  actionId: string;
  actionLabel: string;
  targetMode: 'single_target' | 'aoe';
  warningText: string;
  /** Counter stops a physical attack, Ward a magic one. Missing for other moves and in logs from before January 2027. */
  damageType?: 'physical' | 'magic';
  /** Average damage after armor. Only known if there is one player in the fight. */
  expectedDamage?: number;
}

export interface EffectTickEntry {
  targetType: 'player' | 'mob';
  targetId: string;
  targetName: string;
  effectName: string;
  damage: number;
  damageType: 'physical' | 'magic';
  sourceScalingStat?: 'melee' | 'ranged' | 'magic';
  hpAfter: number;
}

export interface ExpeditionRoundLog {
  round: number;
  roomIndex: number;
  phases: {
    playerAttacks: PlayerRoundActionEntry[];
    defences: DefensiveActionEntry[];
    mobActions: MobActionLogEntry[];
    healing: HealingEntry[];
    effectTicks: EffectTickEntry[];
    outcome: RoundOutcomeEntry;
  };
  telegraphs: MobTelegraphEntry[];
}

// --- Theme Definitions ---

export interface ExpeditionThemeMob {
  key: string;
  name: string;
  /** Row in mob_templates that hp and stats come from. The definitions in code have none. */
  mobTemplateId?: string;
  hp: number;
  stats: CombatantStats;
  actionTemplate: BossTemplateAction[];
}

export interface ExpeditionTheme {
  id: string;
  name: string;
  tier: number;
  mobFamilyKeys: string[];
  trash: ExpeditionThemeMob[];
  elites: ExpeditionThemeMob[];
  miniBoss: ExpeditionThemeMob;
  miniBossAdds: ExpeditionThemeMob[];
  casterAdd: ExpeditionThemeMob;
  finalBoss: {
    mob: ExpeditionThemeMob;
    phase1: BossTemplateAction[];
    phase2: BossTemplateAction[];
    phase3: BossTemplateAction[];
  };
  regularAdd: ExpeditionThemeMob;
}

// --- Token Shop Types ---

export type ExpeditionSetId = 'vanguard' | 'sharpshooter' | 'arcanist';

/** What a player's worn pieces of raid sets give in a guild expedition or a companion raid. */
export interface ExpeditionSetBonuses {
  maxHpPercent: number;
  critChancePercent: number;
  manaRegenPercent: number;
  counterTaunts: boolean;
  doubleHitPercent: number;
  healSplashPercent: number;
}

export interface ExpeditionShopItem {
  id: string;
  setId: ExpeditionSetId;
  name: string;
  slot: string;
  tokenCost: number;
  /** From the item's template. */
  stats: ItemStats;
  setBonus2pc: string;
  setBonus4pc: string;
}
