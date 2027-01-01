import {
  CHARACTER_CONSTANTS,
  COMBAT_CONSTANTS,
  EQUIPMENT_CONSTANTS,
  EXPEDITION_CONSTANTS,
  EXPEDITION_SET_CONSTANTS,
  EXPLORATION_CONSTANTS,
  GATHERING_CONSTANTS,
  HP_CONSTANTS,
  JEWELLERY_SET_CONSTANTS,
  PVP_CONSTANTS,
  SPAR_CONSTANTS,
  WORLD_EVENT_CONSTANTS,
} from './gameConstants';

interface GameNumberRule {
  /** Counts when the table has no valid value. */
  original: number;
  lowest: number;
  highest: number;
  whole: boolean;
}

const RAID_LEVEL_RULE = { lowest: 1, highest: 95, whole: true } as const;
const GEAR_ATTRIBUTE_RULE = { lowest: 0, highest: 1, whole: false } as const;
const PERCENT_RULE = { lowest: 0, highest: 100, whole: true } as const;
/** Costs that a player pays again and again. */
const SMALL_TURN_COST_RULE = { lowest: 1, highest: 1_000, whole: true } as const;
const TURN_COST_RULE = { lowest: 1, highest: 10_000, whole: true } as const;
const DISCOVERY_CHANCE_RULE = { lowest: 0, highest: 0.01, whole: false } as const;
/** Max HP, max stamina and max mana for a point or a level. */
const POOL_PER_POINT_RULE = { lowest: 0, highest: 20, whole: true } as const;
const BONUS_PER_POINT_RULE = { lowest: 0, highest: 2, whole: false } as const;
const CHANCE_PER_POINT_RULE = { lowest: 0, highest: 0.05, whole: false } as const;
const SHARE_RULE = { lowest: 0, highest: 1, whole: false } as const;
/** What a jewellery set adds to one stat. */
const SET_BONUS_RULE = { lowest: 0, highest: 100, whole: true } as const;

/**
 * Numbers that servers read from the `game_numbers` table while they run, so changing one needs no deploy.
 * A key is the place of the number in gameConstants.ts.
 *
 * Several servers can share one database, and all of them follow the same keys and limits.
 * Change them here only together with the other servers.
 */
export const GAME_NUMBER_RULES = {
  'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN': {
    original: EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN,
    lowest: 0,
    highest: 0.15,
    whole: false,
  },
  'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1': {
    original: EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER[0],
    ...RAID_LEVEL_RULE,
  },
  'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.2': {
    original: EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER[1],
    ...RAID_LEVEL_RULE,
  },
  'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.3': {
    original: EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER[2],
    ...RAID_LEVEL_RULE,
  },
  'EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL': {
    original: EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL,
    ...GEAR_ATTRIBUTE_RULE,
  },
  'EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL': {
    original: EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL,
    ...GEAR_ATTRIBUTE_RULE,
  },
  'EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT': {
    original: EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT,
    ...PERCENT_RULE,
  },
  'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_CRIT_CHANCE_PERCENT': {
    original: EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_CRIT_CHANCE_PERCENT,
    ...PERCENT_RULE,
  },
  'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_DOUBLE_HIT_PERCENT': {
    original: EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_DOUBLE_HIT_PERCENT,
    ...PERCENT_RULE,
  },
  'EXPEDITION_SET_CONSTANTS.ARCANIST_MANA_REGEN_PERCENT': {
    original: EXPEDITION_SET_CONSTANTS.ARCANIST_MANA_REGEN_PERCENT,
    ...PERCENT_RULE,
  },
  'EXPEDITION_SET_CONSTANTS.ARCANIST_HEAL_SPLASH_PERCENT': {
    original: EXPEDITION_SET_CONSTANTS.ARCANIST_HEAL_SPLASH_PERCENT,
    ...PERCENT_RULE,
  },
  'EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN': {
    original: EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN,
    lowest: 0,
    highest: 0.02,
    whole: false,
  },
  'EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN': {
    original: EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN,
    ...DISCOVERY_CHANCE_RULE,
  },
  'EXPLORATION_CONSTANTS.RESOURCE_NODE_CHANCE': {
    original: EXPLORATION_CONSTANTS.RESOURCE_NODE_CHANCE,
    ...DISCOVERY_CHANCE_RULE,
  },
  'EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE': {
    original: EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE,
    ...DISCOVERY_CHANCE_RULE,
  },
  'EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN': {
    original: EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN,
    ...DISCOVERY_CHANCE_RULE,
  },
  'EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN': {
    original: EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN,
    ...DISCOVERY_CHANCE_RULE,
  },
  'COMBAT_CONSTANTS.ENCOUNTER_TURN_COST': {
    original: COMBAT_CONSTANTS.ENCOUNTER_TURN_COST,
    ...SMALL_TURN_COST_RULE,
  },
  'GATHERING_CONSTANTS.BASE_TURN_COST': {
    original: GATHERING_CONSTANTS.BASE_TURN_COST,
    ...SMALL_TURN_COST_RULE,
  },
  'WORLD_EVENT_CONSTANTS.BOSS_SIGNUP_TURN_COST': {
    original: WORLD_EVENT_CONSTANTS.BOSS_SIGNUP_TURN_COST,
    ...TURN_COST_RULE,
  },
  'EXPEDITION_CONSTANTS.SIGNUP_TURN_COST': {
    original: EXPEDITION_CONSTANTS.SIGNUP_TURN_COST,
    ...TURN_COST_RULE,
  },
  'SPAR_CONSTANTS.TURN_COST': {
    original: SPAR_CONSTANTS.TURN_COST,
    ...TURN_COST_RULE,
  },
  'PVP_CONSTANTS.SCOUT_TURN_COST': {
    original: PVP_CONSTANTS.SCOUT_TURN_COST,
    ...TURN_COST_RULE,
  },
  'PVP_CONSTANTS.CHALLENGE_TURN_COST': {
    original: PVP_CONSTANTS.CHALLENGE_TURN_COST,
    ...TURN_COST_RULE,
  },
  'PVP_CONSTANTS.REVENGE_TURN_COST': {
    original: PVP_CONSTANTS.REVENGE_TURN_COST,
    ...TURN_COST_RULE,
  },
  'PVP_CONSTANTS.K_FACTOR': {
    original: PVP_CONSTANTS.K_FACTOR,
    lowest: 0,
    highest: 100,
    whole: true,
  },
  'HP_CONSTANTS.HP_PER_VITALITY': {
    original: HP_CONSTANTS.HP_PER_VITALITY,
    ...POOL_PER_POINT_RULE,
  },
  'HP_CONSTANTS.HP_PER_LEVEL': {
    original: HP_CONSTANTS.HP_PER_LEVEL,
    ...POOL_PER_POINT_RULE,
  },
  'HP_CONSTANTS.REST_HEAL_SHARE': {
    original: HP_CONSTANTS.REST_HEAL_SHARE,
    ...SHARE_RULE,
  },
  'CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK': {
    original: CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK,
    ...CHANCE_PER_POINT_RULE,
  },
  'CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK': {
    original: CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK,
    ...SHARE_RULE,
  },
  'COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE': {
    original: COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE,
    ...SHARE_RULE,
  },
  'WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS': {
    original: WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS,
    lowest: 0,
    highest: 1,
    whole: true,
  },
  'WORLD_EVENT_CONSTANTS.BOSS_DAMAGE_MULTIPLIER': {
    original: WORLD_EVENT_CONSTANTS.BOSS_DAMAGE_MULTIPLIER,
    lowest: 0,
    highest: 10,
    whole: false,
  },
  'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT': {
    original: CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT,
    ...POOL_PER_POINT_RULE,
  },
  'CHARACTER_CONSTANTS.REGEN_PER_SPIRIT': {
    original: CHARACTER_CONSTANTS.REGEN_PER_SPIRIT,
    ...BONUS_PER_POINT_RULE,
  },
  'CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED': {
    original: CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED,
    ...CHANCE_PER_POINT_RULE,
  },
  'CHARACTER_CONSTANTS.INITIATIVE_PER_SPEED': {
    original: CHARACTER_CONSTANTS.INITIATIVE_PER_SPEED,
    ...BONUS_PER_POINT_RULE,
  },
  'CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION': {
    original: CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION,
    ...SHARE_RULE,
  },
  'CHARACTER_CONSTANTS.MAX_FIND_BONUS': {
    original: CHARACTER_CONSTANTS.MAX_FIND_BONUS,
    ...SHARE_RULE,
  },
  'JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS': {
    original: JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS,
    ...SET_BONUS_RULE,
  },
  'JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS': {
    original: JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS,
    ...SET_BONUS_RULE,
  },
  'JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS': {
    original: JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS,
    ...SET_BONUS_RULE,
  },
  'JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS': {
    original: JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS,
    ...SET_BONUS_RULE,
  },
  'JEWELLERY_SET_CONSTANTS.WIND_SMALL_BONUS': {
    original: JEWELLERY_SET_CONSTANTS.WIND_SMALL_BONUS,
    ...SET_BONUS_RULE,
  },
  'JEWELLERY_SET_CONSTANTS.WIND_BIG_BONUS': {
    original: JEWELLERY_SET_CONSTANTS.WIND_BIG_BONUS,
    ...SET_BONUS_RULE,
  },
  'JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS': {
    original: JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS,
    ...SET_BONUS_RULE,
  },
  'JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS': {
    original: JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS,
    ...SET_BONUS_RULE,
  },
  /** Not a number of the game. Database triggers raise it with every change of zones, monsters, items, loot or recipes. */
  STATIC_DATA_REVISION: { original: 0, lowest: 0, highest: Number.MAX_SAFE_INTEGER, whole: true },
} as const satisfies Record<string, GameNumberRule>;

export type GameNumberKey = keyof typeof GAME_NUMBER_RULES;
export type GameNumbers = Readonly<Record<GameNumberKey, number>>;

/** ms. Before an action, a server reads the table again if its last reading is this old. */
export const GAME_NUMBERS_MAX_AGE_MS = 10_000;

const GAME_NUMBER_KEYS = Object.keys(GAME_NUMBER_RULES) as GameNumberKey[];

function isValidGameNumber(key: GameNumberKey, value: unknown): value is number {
  const rule = GAME_NUMBER_RULES[key];
  return typeof value === 'number'
    && value >= rule.lowest
    && value <= rule.highest
    && (!rule.whole || Number.isInteger(value));
}

export function findInvalidGameNumbers(values: Readonly<Record<string, unknown>>): GameNumberKey[] {
  return GAME_NUMBER_KEYS.filter((key) => !isValidGameNumber(key, values[key]));
}

/** Takes every valid value, and the original number in place of a missing or invalid one. */
export function readGameNumbers(values: Readonly<Record<string, unknown>>): GameNumbers {
  return Object.fromEntries(GAME_NUMBER_KEYS.map((key) => {
    const value = values[key];
    return [key, isValidGameNumber(key, value) ? value : GAME_NUMBER_RULES[key].original];
  })) as GameNumbers;
}

export const ORIGINAL_GAME_NUMBERS = readGameNumbers({});

export function getExpeditionLevelRequirement(numbers: GameNumbers, tier: number): number {
  return numbers[`EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.${tier as 1 | 2 | 3}`];
}
