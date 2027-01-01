import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';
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
      'EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL': 0,
      'EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL': 0,
      'EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT': 10,
      'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_CRIT_CHANCE_PERCENT': 10,
      'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_DOUBLE_HIT_PERCENT': 15,
      'EXPEDITION_SET_CONSTANTS.ARCANIST_MANA_REGEN_PERCENT': 15,
      'EXPEDITION_SET_CONSTANTS.ARCANIST_HEAL_SPLASH_PERCENT': 30,
      'EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN': 0.005,
      'EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN': 0.0015,
      'EXPLORATION_CONSTANTS.RESOURCE_NODE_CHANCE': 0.0005,
      'EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE': 0.0002,
      'EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN': 0,
      'EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN': 0,
      'COMBAT_CONSTANTS.ENCOUNTER_TURN_COST': 50,
      'GATHERING_CONSTANTS.BASE_TURN_COST': 30,
      'WORLD_EVENT_CONSTANTS.BOSS_SIGNUP_TURN_COST': 200,
      'EXPEDITION_CONSTANTS.SIGNUP_TURN_COST': 300,
      'SPAR_CONSTANTS.TURN_COST': 200,
      'PVP_CONSTANTS.SCOUT_TURN_COST': 100,
      'PVP_CONSTANTS.CHALLENGE_TURN_COST': 500,
      'PVP_CONSTANTS.REVENGE_TURN_COST': 250,
      'PVP_CONSTANTS.K_FACTOR': 32,
      'HP_CONSTANTS.HP_PER_VITALITY': 5,
      'HP_CONSTANTS.HP_PER_LEVEL': 0,
      'HP_CONSTANTS.REST_HEAL_SHARE': 0,
      'CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK': 0,
      'CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK': 0,
      'COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE': 1,
      'WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS': 0,
      'WORLD_EVENT_CONSTANTS.BOSS_DAMAGE_MULTIPLIER': 1,
      'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT': 0,
      'CHARACTER_CONSTANTS.REGEN_PER_SPIRIT': 0,
      'CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED': 0,
      'CHARACTER_CONSTANTS.INITIATIVE_PER_SPEED': 0,
      'CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION': 0,
      'CHARACTER_CONSTANTS.MAX_FIND_BONUS': 0.6,
      'JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS': 0,
      'JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS': 0,
      'JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS': 0,
      'JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS': 0,
      'JEWELLERY_SET_CONSTANTS.WIND_SMALL_BONUS': 0,
      'JEWELLERY_SET_CONSTANTS.WIND_BIG_BONUS': 0,
      'JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS': 0,
      'JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS': 0,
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

  it('has a row with the same original value and limits for each number in the migrations', () => {
    const migrations = resolve(process.cwd(), '../database/prisma/migrations');
    const sql = readdirSync(migrations, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => readFileSync(resolve(migrations, entry.name, 'migration.sql'), 'utf8'))
      .filter((text) => text.includes('INSERT INTO "game_numbers"'))
      .join('\n');
    const rows = [...sql.matchAll(/\('([\w.]+)', ([\d.]+), ([\d.]+), ([\d.]+), (true|false),/g)]
      .map(([, key, original, lowest, highest, whole]) => [key, {
        original: Number(original),
        lowest: Number(lowest),
        highest: Number(highest),
        whole: whole === 'true',
      }]);

    expect(Object.fromEntries(rows)).toEqual(GAME_NUMBER_RULES);
  });

  it('finds the raid level of each tier', () => {
    expect([1, 2, 3].map((tier) => getExpeditionLevelRequirement(ORIGINAL_GAME_NUMBERS, tier))).toEqual([10, 16, 23]);
  });
});
