import { describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

vi.mock('../services/gameNumbersService', () => ({ getGameNumbers: vi.fn() }));

import { getGameNumbers } from '../services/gameNumbersService';
import { gameNumbersRouter } from './gameNumbers';

function findHandler(method: string, path: string) {
  const layer = (gameNumbersRouter as any).stack.find(
    (entry: any) => entry.route?.path === path && entry.route?.methods[method],
  );
  if (!layer) throw new Error(`No ${method.toUpperCase()} ${path} handler found`);
  const handlers = layer.route.stack.map((stackEntry: any) => stackEntry.handle);
  return handlers[handlers.length - 1];
}

describe('GET /game-numbers', () => {
  it('returns the numbers in use without the revision of the static data', async () => {
    vi.mocked(getGameNumbers).mockResolvedValue({
      ...ORIGINAL_GAME_NUMBERS,
      'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN': 0.03,
      STATIC_DATA_REVISION: 12,
    });
    const res = { json: vi.fn() };

    await findHandler('get', '/')({}, res, vi.fn());

    expect(res.json).toHaveBeenCalledWith({
      numbers: {
        'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN': 0.03,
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
      },
    });
  });
});
