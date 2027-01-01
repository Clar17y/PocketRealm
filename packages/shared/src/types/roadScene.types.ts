import type { TaxInfo } from './guild.types';
import type { SkillType } from './player.types';
import type { QuestProgressUpdate } from './quest.types';
import type { StateUpdates } from './stateUpdates.types';
import type { WorldEventData, WorldEventEffectType } from './worldEvent.types';

/** Where a player can meet a scene: at the end of an exploration or of a journey. */
export type RoadScenePlace = 'explore' | 'travel';

/** What changes in the zone of the scene for some hours, only for this player. */
export interface RoadSceneEffect {
  title: string;
  type: WorldEventEffectType;
  /** A share, as in world events. */
  value: number;
  /** Only monsters of this family. */
  family?: string;
  /** Only this resource. */
  resource?: string;
  hours: number;
}

/** What an option can lead to. Players see all of it before they choose, except how it is told. */
export interface RoadSceneOutcome {
  /** Percent. Those of an option add up to 100. */
  chance: number;
  gold?: number;
  turns?: number;
  /** Share of the maximum health, lost if it is negative. Nobody is knocked out by it. */
  health?: number;
  /** The loot of a hidden cache. */
  cache?: true;
  /** The family whose camp the player finds. */
  camp?: string;
  effect?: RoadSceneEffect;
}

export interface RoadSceneOption {
  key: string;
  label: string;
  /** Paid in any case. The guild tax comes on top of the turns. */
  cost?: { gold?: number; turns?: number };
  needs?: { skill: SkillType; level: number };
  /** Another scene will come back to this choice. */
  later?: true;
  outcomes: RoadSceneOutcome[];
}

/** A scene that waits for the player's choice. */
export interface RoadSceneData {
  key: string;
  title: string;
  text: string;
  zone: { id: string; name: string };
  options: RoadSceneOption[];
}

/** What came of a choice. */
export interface RoadSceneResult {
  text: string;
  /** What was won, without the cost. */
  gold: number;
  turnsWon: number;
  /** Health points, lost if it is negative. */
  health: number;
  cache: {
    materials: Array<{ itemTemplateId: string; name: string; quantity: number }>;
    soulboundItem: { itemTemplateId: string; name: string; rarity: string } | null;
  } | null;
  camp: { encounterSiteId: string; mobFamilyId: string; siteName: string; size: string; totalMobs: number } | null;
  effect: WorldEventData | null;
  turns: { currentTurns: number; timeToCapMs: number | null; lastRegenAt: string };
  tax: TaxInfo | null;
  questProgress?: QuestProgressUpdate[];
  pendingLootSessionId?: string;
  stateUpdates: Partial<StateUpdates>;
}
