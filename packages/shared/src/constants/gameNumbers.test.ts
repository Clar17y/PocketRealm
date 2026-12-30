import { describe, expect, it } from 'vitest';
import {
  findInvalidGameNumbers,
  GAME_NUMBER_RULES,
  getExpeditionLevelRequirement,
  ORIGINAL_GAME_NUMBERS,
  readGameNumbers,
} from './gameNumbers';

const AMBUSH = 'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN';
const RAID_LEVEL = 'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1';

describe('game numbers', () => {
  it('keeps the original numbers of the game', () => {
    expect(ORIGINAL_GAME_NUMBERS).toEqual({
      'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN': 0.04,
      'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1': 10,
      'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.2': 16,
      'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.3': 23,
      STATIC_DATA_REVISION: 0,
    });
  });

  it('allows the original numbers and both limits', () => {
    const lowest = Object.fromEntries(Object.entries(GAME_NUMBER_RULES).map(([key, rule]) => [key, rule.lowest]));
    const highest = Object.fromEntries(Object.entries(GAME_NUMBER_RULES).map(([key, rule]) => [key, rule.highest]));

    for (const values of [ORIGINAL_GAME_NUMBERS, lowest, highest]) {
      expect(findInvalidGameNumbers(values)).toEqual([]);
      expect(readGameNumbers(values)).toEqual(values);
    }
  });

  it('takes changed numbers and ignores unknown keys', () => {
    expect(readGameNumbers({ ...ORIGINAL_GAME_NUMBERS, [AMBUSH]: 0.03, [RAID_LEVEL]: 15, UNKNOWN: 7 })).toEqual({
      ...ORIGINAL_GAME_NUMBERS,
      [AMBUSH]: 0.03,
      [RAID_LEVEL]: 15,
    });
  });

  it.each([
    [AMBUSH, 0.16],
    [AMBUSH, -0.01],
    [AMBUSH, Number.NaN],
    [AMBUSH, '0.03'],
    [AMBUSH, null],
    [AMBUSH, undefined],
    [RAID_LEVEL, 0],
    [RAID_LEVEL, 96],
    [RAID_LEVEL, 12.5],
    [RAID_LEVEL, Number.POSITIVE_INFINITY],
  ])('uses the original number when %s is %s', (key, value) => {
    const values = { ...ORIGINAL_GAME_NUMBERS, [key]: value };
    expect(findInvalidGameNumbers(values)).toEqual([key]);
    expect(readGameNumbers(values)).toEqual(ORIGINAL_GAME_NUMBERS);
  });

  it('finds the raid level of each tier', () => {
    expect([1, 2, 3].map((tier) => getExpeditionLevelRequirement(ORIGINAL_GAME_NUMBERS, tier))).toEqual([10, 16, 23]);
  });
});
