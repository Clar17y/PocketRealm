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
      },
    });
  });
});
