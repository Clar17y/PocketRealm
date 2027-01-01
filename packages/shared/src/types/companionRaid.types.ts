import type { ExpeditionMobInfo, ExpeditionRoomType, ExpeditionRoundLog, RaidMemberData } from './expedition.types';

// --- Raids that one player fights with hired companions ---

export type CompanionRole = 'tank' | 'healer' | 'damage';

/** Somebody a player can hire for a raid. */
export interface CompanionData {
  id: string;
  name: string;
  role: CompanionRole;
  description: string;
  /** In gold, for one raid. */
  price: number;
  hp: number;
  accuracy: number;
  defence: number;
  magicDefence: number;
  dodge: number;
  damageMin: number;
  damageMax: number;
  damageType: 'physical' | 'magic';
  critChance: number;
  critDamage: number;
  stamina: number;
  staminaRegen: number;
  mana: number;
  manaRegen: number;
  /** One per round, then from the start again. */
  actions: string[];
}

export interface CompanionRaidData {
  id: string;
  themeId: string;
  status: 'in_progress' | 'completed' | 'failed';
  /** A lost room begins again. There are `EXPEDITION_CONSTANTS.MAX_ATTEMPTS` for the whole raid. */
  attempt: number;
  currentRoom: number;
  roomTypes: ExpeditionRoomType[];
  roundNumber: number;
  /** The enemies who still stand. */
  mobs: ExpeditionMobInfo[];
  /** The player first, then the companions. */
  party: RaidMemberData[];
  /** The rounds of the current room, or of the one before if nobody has fought in this one yet. */
  roundLogs: ExpeditionRoundLog[];
  tokensEarned: number;
}

export interface CompanionRaidTheme {
  id: string;
  /** Null while the player can start it. */
  opensAt: string | null;
  timesCompleted: number;
}

export interface CompanionRaidOverview {
  companions: CompanionData[];
  themes: CompanionRaidTheme[];
  raid: CompanionRaidData | null;
}

/** Where a raid stands. */
export type CompanionRaidPosition = Pick<CompanionRaidData, 'id' | 'attempt' | 'currentRoom' | 'roundNumber'>;

/**
 * The position is the one that the player saw. Without it, a request that arrives twice would fight twice, and one from
 * an old tab would fight in a raid that the player began elsewhere.
 */
export interface CompanionRaidOrders extends CompanionRaidPosition {
  mode: 'round' | 'room';
  /** Whom the whole party attacks. Without it, everybody goes for the enemy with the lowest HP. */
  targetMobId?: string;
  /** Whom heals go to. Without it, the member with the lowest HP gets them. */
  healTargetId?: string;
}

export interface CompanionRaidFight {
  raid: CompanionRaidData;
  outcome: 'undecided' | 'cleared' | 'lost';
  tokensAwarded: number;
}
