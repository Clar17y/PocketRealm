import type { DungeonBonusId } from '../constants/gameConstants';
import type { CombatPotion } from './combat.types';
import type { NextTemplateAction } from './combatAction.types';
import type {
  EncounterMobRole,
  EncounterMobSnapshot,
  EncounterPlayerState,
  EncounterRoundSnapshot,
} from './encounter.types';
import type { MobTelegraphEntry } from './expedition.types';

/** What a bonus helps with. After each floor the player chooses between one of each kind. */
export type DungeonBonusKind = 'might' | 'guard' | 'fortune';

/** What one bonus of its kind adds. Taken twice, it adds twice as much. */
export interface DungeonBonusEffect {
  /** Percent of the player's own value */
  damagePercent?: number;
  defencePercent?: number;
  maxHpPercent?: number;
  /** Percent more damage on floors with an elite or a mini-boss */
  leaderDamagePercent?: number;
  /** Percentage points */
  critChancePoints?: number;
  critDamagePoints?: number;
  /** Percent of the stamina and mana that come back each round */
  regenPercent?: number;
  /** Avoidance, in percent of the accuracy of an ordinary monster */
  avoidPercent?: number;
  /** Percent of maximum HP that come back after each floor, on top of the usual rest */
  restHpPercent?: number;
  /** At once: percent of maximum HP */
  healPercent?: number;
  /** At once: percent of maximum stamina and mana */
  refillPercent?: number;
  /** Percent more loot on the floors that follow */
  lootPercent?: number;
  /** Percentage points of the loot that a defeat costs less */
  safeLootPoints?: number;
}

export interface DungeonBonusDefinition {
  kind: DungeonBonusKind;
  name: string;
  description: string;
  effect: DungeonBonusEffect;
}

/** A monster of a floor, as the database keeps it for the week */
export interface DungeonMobSlot {
  slot: number;
  mobTemplateId: string;
  role: EncounterMobRole;
  prefix: string | null;
}

// --- API responses ---

/** Before a floor, in a fight by hand, or after a floor in front of the three bonuses */
export type DungeonRunState = 'ready' | 'fighting' | 'choosing';

export interface DungeonLootItem {
  itemTemplateId: string;
  name: string;
  itemType: string;
  quantity: number;
}

export interface DungeonFloorView {
  floor: number;
  mobFamilyName: string;
  mobs: EncounterMobSnapshot[];
  turnCost: number;
}

/** A fight by hand, as far as it has got */
export interface DungeonFightView {
  /** Attacks announced for the first round. Later ones are in the log of the round before. Not every server sends them yet. */
  telegraphs?: MobTelegraphEntry[];
  rounds: EncounterRoundSnapshot[];
  /** The player has picked a move or a target, so the floor pays like a room fought by hand. */
  byHand: boolean;
  nextAction: NextTemplateAction;
  /** Those in the player's backpack, by kind. Kinds that they have none of are missing. */
  potions: Partial<Record<CombatPotion['potionType'], number>>;
}

export interface DungeonRunView {
  week: string;
  /** The player's level when they came in. The monsters keep to it. */
  level: number;
  state: DungeonRunState;
  /** Floors cleared so far */
  depth: number;
  player: Omit<EncounterPlayerState, 'activeEffects'>;
  bonuses: DungeonBonusId[];
  /** One of these, while the player is choosing. Otherwise empty. */
  bonusOffer: DungeonBonusId[];
  loot: DungeonLootItem[];
  /** The floor that comes next or is being fought */
  nextFloor: DungeonFloorView;
  /** Only in the state `fighting`. Missing there if the fight runs on another website, which alone can go on with it. */
  fight: DungeonFightView | null;
}

export interface DungeonRankingRow {
  rank: number;
  playerId: string;
  username: string;
  characterLevel: number;
  isBot: boolean;
  depth: number;
}

export interface DungeonOverview {
  /** The Monday on which this week's dungeon opened */
  week: string;
  weekEndsAt: string;
  run: DungeonRunView | null;
  ranking: DungeonRankingRow[];
  ownRank: DungeonRankingRow | null;
}

/** What a player takes home when a run ends */
export interface DungeonPayout {
  loot: DungeonLootItem[];
  /** Set if the backpack has no room for all of it */
  pendingLootSessionId: string | null;
}

export interface DungeonFightResult extends Pick<DungeonFightView, 'telegraphs'> {
  outcome: 'ongoing' | 'cleared' | 'defeated';
  floor: number;
  initialMobs: EncounterMobSnapshot[];
  /** Those that this request has played */
  rounds: EncounterRoundSnapshot[];
  byHand: boolean;
  /** What the floor gave, once it is cleared */
  found: DungeonLootItem[];
  /** After a defeat. It ends the run. */
  payout: DungeonPayout | null;
  run: DungeonRunView | null;
}
