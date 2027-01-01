import { EXPLORATION_CONSTANTS, WORLD_EVENT_CONSTANTS, type GameNumbers } from '@pocketrealm/shared';

export type ExplorationOutcomeType =
  | 'ambush'
  | 'encounter_site'
  | 'resource_node'
  | 'hidden_cache'
  | 'zone_exit'
  | 'event_discovery';

export interface ExplorationOutcome {
  type: ExplorationOutcomeType;
  turnOccurred: number;
}

export interface ExplorationEstimate {
  turns: number;
  ambushChance: number;
  encounterSiteChance: number;
  resourceNodeChance: number;
  hiddenCacheChance: number;
  zoneExitChance: number;
  expectedAmbushes: number;
  expectedEncounterSites: number;
}

export interface ExplorationRateOptions {
  spawnRateMultiplier?: number;
  encounterSiteRateMultiplier?: number;
  resourceNodeRateMultiplier?: number;
  hiddenCacheRateMultiplier?: number;
  /** The player's points in Perception. They find more, but don't meet more ambushes. */
  perception?: number;
}

/** Chances per turn from the shared table, with the multipliers of this trip. */
export function getExplorationRates(
  numbers: GameNumbers,
  {
    spawnRateMultiplier = 1,
    encounterSiteRateMultiplier = 1,
    resourceNodeRateMultiplier = 1,
    hiddenCacheRateMultiplier = 1,
    perception = 0,
  }: ExplorationRateOptions,
) {
  const findMultiplier = 1 + Math.min(
    perception * numbers['CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION'],
    numbers['CHARACTER_CONSTANTS.MAX_FIND_BONUS'],
  );
  return {
    ambush: numbers['EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN'] * spawnRateMultiplier,
    encounterSite: numbers['EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN']
      * spawnRateMultiplier
      * encounterSiteRateMultiplier
      * findMultiplier,
    resourceNode: numbers['EXPLORATION_CONSTANTS.RESOURCE_NODE_CHANCE'] * resourceNodeRateMultiplier * findMultiplier,
    hiddenCache: numbers['EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE'] * hiddenCacheRateMultiplier * findMultiplier,
  };
}

/**
 * Calculate cumulative probability for an event occurring
 * over N turns, given per-turn probability p.
 *
 * Formula: 1 - (1 - p)^n
 */
export function cumulativeProbability(perTurnChance: number, turns: number): number {
  if (turns <= 0) return 0;
  if (perTurnChance <= 0) return 0;
  if (perTurnChance >= 1) return 1;

  return 1 - Math.pow(1 - perTurnChance, turns);
}

/**
 * Estimate outcomes for a given number of exploration turns.
 */
export function estimateExploration(
  turns: number,
  numbers: GameNumbers,
  zoneExitChance: number | null = null,
  rateOptions: ExplorationRateOptions = {},
): ExplorationEstimate {
  const rates = getExplorationRates(numbers, rateOptions);
  return {
    turns,
    ambushChance: cumulativeProbability(rates.ambush, turns),
    encounterSiteChance: cumulativeProbability(rates.encounterSite, turns),
    resourceNodeChance: cumulativeProbability(rates.resourceNode, turns),
    hiddenCacheChance: cumulativeProbability(rates.hiddenCache, turns),
    zoneExitChance: zoneExitChance != null && zoneExitChance > 0
      ? cumulativeProbability(zoneExitChance, turns)
      : 0,
    expectedAmbushes: turns * rates.ambush,
    expectedEncounterSites: turns * rates.encounterSite,
  };
}

/**
 * Simulate exploration and determine what was discovered.
 * Returns list of outcomes in order they occurred.
 */
export function simulateExploration(
  turns: number,
  numbers: GameNumbers,
  zoneExitChance: number | null = null,
  rateOptions: ExplorationRateOptions = {},
): ExplorationOutcome[] {
  const outcomes: ExplorationOutcome[] = [];
  let canDiscoverZoneExit = zoneExitChance != null && zoneExitChance > 0;
  let canDiscoverEvent = true;
  const rates = getExplorationRates(numbers, rateOptions);

  for (let t = 1; t <= turns; t++) {
    if (Math.random() < rates.ambush) {
      outcomes.push({ type: 'ambush', turnOccurred: t });
    }

    if (Math.random() < rates.encounterSite) {
      outcomes.push({ type: 'encounter_site', turnOccurred: t });
    }

    if (Math.random() < rates.resourceNode) {
      outcomes.push({ type: 'resource_node', turnOccurred: t });
    }

    if (Math.random() < rates.hiddenCache) {
      outcomes.push({ type: 'hidden_cache', turnOccurred: t });
    }

    if (canDiscoverZoneExit && Math.random() < zoneExitChance!) {
      outcomes.push({ type: 'zone_exit', turnOccurred: t });
      canDiscoverZoneExit = false;
    }

    if (canDiscoverEvent && Math.random() < WORLD_EVENT_CONSTANTS.EVENT_DISCOVERY_CHANCE_PER_TURN) {
      outcomes.push({ type: 'event_discovery', turnOccurred: t });
      canDiscoverEvent = false;
    }
  }

  return outcomes.sort((a, b) => a.turnOccurred - b.turnOccurred);
}

export interface TravelAmbushOutcome {
  turnOccurred: number;
}

export function simulateTravelAmbushes(turns: number, chancePerTurn: number): TravelAmbushOutcome[] {
  const outcomes: TravelAmbushOutcome[] = [];
  for (let t = 1; t <= turns; t++) {
    if (Math.random() < chancePerTurn) {
      outcomes.push({ turnOccurred: t });
    }
  }
  return outcomes;
}

/**
 * Validate exploration turn amount.
 */
export function validateExplorationTurns(turns: number): { valid: boolean; error?: string } {
  if (!Number.isInteger(turns)) {
    return { valid: false, error: 'Turn amount must be an integer' };
  }
  if (turns < EXPLORATION_CONSTANTS.MIN_EXPLORATION_TURNS) {
    return {
      valid: false,
      error: `Minimum exploration is ${EXPLORATION_CONSTANTS.MIN_EXPLORATION_TURNS} turns`,
    };
  }
  if (turns > EXPLORATION_CONSTANTS.MAX_EXPLORATION_TURNS) {
    return {
      valid: false,
      error: `Maximum exploration is ${EXPLORATION_CONSTANTS.MAX_EXPLORATION_TURNS} turns`,
    };
  }
  return { valid: true };
}
