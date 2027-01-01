import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXPLORATION_CONSTANTS, ORIGINAL_GAME_NUMBERS, type GameNumbers } from '@pocketrealm/shared';
import {
  cumulativeProbability,
  estimateExploration,
  simulateExploration,
  simulateTravelAmbushes,
  validateExplorationTurns,
} from './probabilityModel';

const CHANGED_NUMBERS: GameNumbers = {
  ...ORIGINAL_GAME_NUMBERS,
  'EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN': 0.02,
  'EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN': 0.01,
  'EXPLORATION_CONSTANTS.RESOURCE_NODE_CHANCE': 0.008,
  'EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE': 0.006,
};

describe('cumulativeProbability', () => {
  it('returns 0 when turns is 0', () => {
    expect(cumulativeProbability(0.5, 0)).toBe(0);
  });

  it('returns 0 when perTurnChance is 0', () => {
    expect(cumulativeProbability(0, 100)).toBe(0);
  });

  it('returns 1 when perTurnChance is 1', () => {
    expect(cumulativeProbability(1, 5)).toBe(1);
  });

  it('returns 0 for negative turns', () => {
    expect(cumulativeProbability(0.5, -5)).toBe(0);
  });

  it('calculates 1 - (1-p)^n correctly', () => {
    // 1 - (1 - 0.1)^10 = 1 - 0.9^10 ≈ 0.6513
    expect(cumulativeProbability(0.1, 10)).toBeCloseTo(1 - Math.pow(0.9, 10));
  });

  it('approaches 1 with many turns', () => {
    expect(cumulativeProbability(0.01, 1000)).toBeGreaterThan(0.99);
  });

  it('returns exact per-turn chance for 1 turn', () => {
    expect(cumulativeProbability(0.3, 1)).toBeCloseTo(0.3);
  });
});

describe('estimateExploration', () => {
  it('returns correct structure', () => {
    const est = estimateExploration(100, ORIGINAL_GAME_NUMBERS);
    expect(est).toHaveProperty('turns', 100);
    expect(est).toHaveProperty('ambushChance');
    expect(est).toHaveProperty('encounterSiteChance');
    expect(est).toHaveProperty('resourceNodeChance');
    expect(est).toHaveProperty('hiddenCacheChance');
    expect(est).toHaveProperty('zoneExitChance');
    expect(est).toHaveProperty('expectedAmbushes');
    expect(est).toHaveProperty('expectedEncounterSites');
  });

  it.each([
    [ORIGINAL_GAME_NUMBERS, 0.005, 0.0015, 0.0005, 0.0002],
    [CHANGED_NUMBERS, 0.02, 0.01, 0.008, 0.006],
  ])('calculates all chances from the given numbers', (numbers, ambush, site, node, cache) => {
    const est = estimateExploration(200, numbers);
    expect(est.ambushChance).toBeCloseTo(cumulativeProbability(ambush, 200), 10);
    expect(est.encounterSiteChance).toBeCloseTo(cumulativeProbability(site, 200), 10);
    expect(est.resourceNodeChance).toBeCloseTo(cumulativeProbability(node, 200), 10);
    expect(est.hiddenCacheChance).toBeCloseTo(cumulativeProbability(cache, 200), 10);
    expect(est.expectedAmbushes).toBeCloseTo(200 * ambush, 10);
    expect(est.expectedEncounterSites).toBeCloseTo(200 * site, 10);
  });

  it('returns 0 zone exit chance when no zone exit chance provided', () => {
    const est = estimateExploration(100, ORIGINAL_GAME_NUMBERS);
    expect(est.zoneExitChance).toBe(0);
  });

  it('returns 0 zone exit chance when null', () => {
    const est = estimateExploration(100, ORIGINAL_GAME_NUMBERS, null);
    expect(est.zoneExitChance).toBe(0);
  });

  it('calculates zone exit chance when provided', () => {
    const est = estimateExploration(100, ORIGINAL_GAME_NUMBERS, 0.01);
    expect(est.zoneExitChance).toBeCloseTo(cumulativeProbability(0.01, 100));
  });

  it('multiplies the hidden cache chance for a champion', () => {
    const est = estimateExploration(100, CHANGED_NUMBERS, null, { hiddenCacheRateMultiplier: 1.1 });
    expect(est.hiddenCacheChance).toBeCloseTo(cumulativeProbability(0.0066, 100), 10);
    expect(est.resourceNodeChance).toBeCloseTo(cumulativeProbability(0.008, 100), 10);
  });

  it('supports separate rate multipliers for prospecting', () => {
    const est = estimateExploration(1000, ORIGINAL_GAME_NUMBERS, null, {
      spawnRateMultiplier: 1,
      encounterSiteRateMultiplier: 1 / 3,
      resourceNodeRateMultiplier: 3,
    });

    expect(est.expectedAmbushes).toBeCloseTo(5);
    expect(est.expectedEncounterSites).toBeCloseTo(0.5);
    expect(est.resourceNodeChance).toBeCloseTo(cumulativeProbability(0.0015, 1000));
  });

  it('applies the spawn rate multiplier to ambushes and sites only', () => {
    const est = estimateExploration(1000, ORIGINAL_GAME_NUMBERS, null, { spawnRateMultiplier: 0.75 });

    expect(est.expectedAmbushes).toBeCloseTo(3.75);
    expect(est.expectedEncounterSites).toBeCloseTo(1.125);
    expect(est.resourceNodeChance).toBeCloseTo(cumulativeProbability(0.0005, 1000));
  });

  it.each([
    { perception: 10, bonusPerPoint: 0, multiplier: 1 },
    { perception: 10, bonusPerPoint: 0.03, multiplier: 1.3 },
    { perception: 50, bonusPerPoint: 0.03, multiplier: 1.6 },
  ])('finds $multiplier times as much with $perception Perception at $bonusPerPoint a point, but no more ambushes', ({
    perception, bonusPerPoint, multiplier,
  }) => {
    const numbers = { ...ORIGINAL_GAME_NUMBERS, 'CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION': bonusPerPoint };
    const est = estimateExploration(1000, numbers, null, { perception });

    expect(est.expectedAmbushes).toBeCloseTo(5);
    expect(est.expectedEncounterSites).toBeCloseTo(1.5 * multiplier);
    expect(est.resourceNodeChance).toBeCloseTo(cumulativeProbability(0.0005 * multiplier, 1000), 10);
    expect(est.hiddenCacheChance).toBeCloseTo(cumulativeProbability(0.0002 * multiplier, 1000), 10);
  });
});

describe('simulateExploration', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns empty array with deterministic no-trigger rolls', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const outcomes = simulateExploration(5, ORIGINAL_GAME_NUMBERS);
    expect(outcomes).toEqual([]);
  });

  it.each([
    [ORIGINAL_GAME_NUMBERS, [0.004, 0.0014, 0.0004, 0.0001], [0.005, 0.0015, 0.0005, 0.0002]],
    [CHANGED_NUMBERS, [0.019, 0.009, 0.007, 0.005], [0.02, 0.01, 0.008, 0.006]],
  ])('compares each roll with the given numbers', (numbers, hits, misses) => {
    const random = vi.spyOn(Math, 'random');
    for (const roll of [...hits, 0.999, ...misses]) random.mockReturnValueOnce(roll);
    random.mockReturnValue(0.999);

    // One roll each for ambush, site, node, cache and event in every turn
    expect(simulateExploration(2, numbers)).toEqual([
      { type: 'ambush', turnOccurred: 1 },
      { type: 'encounter_site', turnOccurred: 1 },
      { type: 'resource_node', turnOccurred: 1 },
      { type: 'hidden_cache', turnOccurred: 1 },
    ]);
  });

  it('detects ambush when roll is below threshold', () => {
    // Each turn checks 4-5 events; first check is ambush
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0.001) // ambush triggers (< 0.005)
      .mockReturnValue(0.999);    // everything else fails
    const outcomes = simulateExploration(1, ORIGINAL_GAME_NUMBERS);
    expect(outcomes.some(o => o.type === 'ambush')).toBe(true);
  });

  it('discovers zone exit at most once', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValue(0.0001); // everything triggers
    const outcomes = simulateExploration(5, ORIGINAL_GAME_NUMBERS, 0.5);
    const zoneExits = outcomes.filter(o => o.type === 'zone_exit');
    expect(zoneExits.length).toBe(1);
  });

  it('multiplies the hidden cache chance for a champion', () => {
    const rollCache = (hiddenCacheRateMultiplier: number) => {
      vi.spyOn(Math, 'random')
        .mockReturnValueOnce(0.9)
        .mockReturnValueOnce(0.9)
        .mockReturnValueOnce(0.9)
        .mockReturnValueOnce(0.0065)
        .mockReturnValue(0.9);
      return simulateExploration(1, CHANGED_NUMBERS, null, { hiddenCacheRateMultiplier });
    };
    expect(rollCache(1)).toEqual([]);
    expect(rollCache(1.1)).toEqual([{ type: 'hidden_cache', turnOccurred: 1 }]);
  });

  it('uses separate rate multipliers for resource node checks', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0.9) // ambush
      .mockReturnValueOnce(0.9) // site
      .mockReturnValueOnce(0.001) // resource node: hit with 3x multiplier
      .mockReturnValue(0.9);

    const outcomes = simulateExploration(1, ORIGINAL_GAME_NUMBERS, null, {
      spawnRateMultiplier: 1,
      encounterSiteRateMultiplier: 1,
      resourceNodeRateMultiplier: 3,
    });

    expect(outcomes.some((o) => o.type === 'resource_node')).toBe(true);
  });

  it('results are sorted by turnOccurred', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0001);
    const outcomes = simulateExploration(3, ORIGINAL_GAME_NUMBERS, 0.5);
    for (let i = 1; i < outcomes.length; i++) {
      expect(outcomes[i].turnOccurred).toBeGreaterThanOrEqual(outcomes[i - 1].turnOccurred);
    }
  });
});

describe('simulateTravelAmbushes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns empty when no ambushes trigger', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    expect(simulateTravelAmbushes(10, 0.04)).toEqual([]);
  });

  it('detects ambush on qualifying rolls', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0.01)
      .mockReturnValue(0.999);
    const result = simulateTravelAmbushes(5, 0.04);
    expect(result.length).toBe(1);
    expect(result[0].turnOccurred).toBe(1);
  });

  it('uses the given chance for every turn', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.03);
    expect(simulateTravelAmbushes(3, 0.03)).toEqual([]);
    expect(simulateTravelAmbushes(3, 0.04).map((o) => o.turnOccurred)).toEqual([1, 2, 3]);
  });

  it('never triggers with chance 0', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(simulateTravelAmbushes(10, 0)).toEqual([]);
  });
});

describe('simulateExploration with spawnRateMultiplier', () => {
  afterEach(() => vi.restoreAllMocks());

  it('increases ambush frequency with spawnRateMultiplier > 1', () => {
    // AMBUSH_CHANCE_PER_TURN is 0.005. With multiplier 2.0, effective chance is 0.01.
    // Math.random returning 0.008: 0.008 < 0.01 -> ambush triggers
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0.008) // ambush check -> hit (0.008 < 0.01)
      .mockReturnValue(0.999);    // everything else -> miss
    const outcomes = simulateExploration(1, ORIGINAL_GAME_NUMBERS, null, { spawnRateMultiplier: 2 });
    expect(outcomes.some(o => o.type === 'ambush')).toBe(true);
  });

  it('does not increase ambush with multiplier 1.0 for same roll', () => {
    // Same roll 0.008, but with multiplier 1.0, effective chance is 0.005 -> miss
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0.008) // ambush: 0.008 > 0.005 -> miss
      .mockReturnValue(0.999);
    const outcomes = simulateExploration(1, ORIGINAL_GAME_NUMBERS, null, { spawnRateMultiplier: 1 });
    expect(outcomes.some(o => o.type === 'ambush')).toBe(false);
  });

  it('defaults to multiplier 1 when not provided', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0.008)
      .mockReturnValue(0.999);
    const outcomes = simulateExploration(1, ORIGINAL_GAME_NUMBERS);
    expect(outcomes.some(o => o.type === 'ambush')).toBe(false);
  });
});

describe('estimateExploration with spawnRateMultiplier', () => {
  it('scales ambush and encounter site expectations', () => {
    const base = estimateExploration(100, ORIGINAL_GAME_NUMBERS);
    const boosted = estimateExploration(100, ORIGINAL_GAME_NUMBERS, null, { spawnRateMultiplier: 1.5 });
    expect(boosted.expectedAmbushes).toBeCloseTo(base.expectedAmbushes * 1.5);
    expect(boosted.expectedEncounterSites).toBeCloseTo(base.expectedEncounterSites * 1.5);
  });

  it('does not scale resource, cache, or zone exit chances', () => {
    const base = estimateExploration(100, ORIGINAL_GAME_NUMBERS, 0.01);
    const boosted = estimateExploration(100, ORIGINAL_GAME_NUMBERS, 0.01, { spawnRateMultiplier: 2 });
    expect(boosted.resourceNodeChance).toBeCloseTo(base.resourceNodeChance);
    expect(boosted.hiddenCacheChance).toBeCloseTo(base.hiddenCacheChance);
    expect(boosted.zoneExitChance).toBeCloseTo(base.zoneExitChance);
  });
});

describe('validateExplorationTurns', () => {
  it('accepts valid turn count', () => {
    expect(validateExplorationTurns(100)).toEqual({ valid: true });
  });

  it('accepts minimum', () => {
    expect(validateExplorationTurns(EXPLORATION_CONSTANTS.MIN_EXPLORATION_TURNS))
      .toEqual({ valid: true });
  });

  it('accepts maximum', () => {
    expect(validateExplorationTurns(EXPLORATION_CONSTANTS.MAX_EXPLORATION_TURNS))
      .toEqual({ valid: true });
  });

  it('rejects non-integer', () => {
    const result = validateExplorationTurns(10.5);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('integer');
  });

  it('rejects below minimum', () => {
    const result = validateExplorationTurns(1);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('Minimum');
  });

  it('rejects above maximum', () => {
    const result = validateExplorationTurns(99_999);
    expect(result.valid).toBe(false);
    expect(result.error).toContain('Maximum');
  });
});
