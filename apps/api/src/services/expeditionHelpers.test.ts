import { describe, expect, it, vi } from 'vitest';
import { EXPEDITION_THEMES } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { ORIGINAL_GAME_NUMBERS, type ExpeditionTheme } from '@pocketrealm/shared';

vi.mock('@pocketrealm/database', () => import('../__mocks__/database.js'));
vi.mock('./staticDataCacheService', () => ({ getCachedExpeditionMobTemplates: vi.fn() }));
vi.mock('./attributesService', () => ({
  getPlayerProgressionState: vi.fn().mockResolvedValue({ characterLevel: 12, attributes: { vitality: 5 } }),
}));
vi.mock('./equipmentService', () => ({
  getEquipmentStats: vi.fn().mockResolvedValue({ health: 34 }),
  getWornSetIds: vi.fn(),
}));

import { getExpeditionFighter, loadExpeditionTheme } from './expeditionHelpers';
import { getWornSetIds } from './equipmentService';
import { getCachedExpeditionMobTemplates } from './staticDataCacheService';

type MobTemplateRow = Awaited<ReturnType<typeof getCachedExpeditionMobTemplates>>[number];

function themeMobs(theme: ExpeditionTheme) {
  return [
    ...theme.trash, ...theme.elites, theme.miniBoss,
    ...theme.miniBossAdds, theme.casterAdd, theme.finalBoss.mob,
    theme.regularAdd,
  ];
}

/** One row for every mob of the theme. */
function makeRows(theme: ExpeditionTheme, id: string, seasonId: string | null) {
  return themeMobs(theme).map(({ name }) => ({
    id: `${id} ${name}`,
    seasonId,
    name,
    hp: 777,
    accuracy: 31,
    defence: 32,
    magicDefence: 33,
    evasion: 34,
    damageMin: 35,
    damageMax: 36,
    damageType: 'magic',
  }) as MobTemplateRow);
}

describe('loadExpeditionTheme', () => {
  it.each(EXPEDITION_THEMES)('takes the numbers of every mob in $id from its row, and only the numbers', async (theme) => {
    vi.mocked(getCachedExpeditionMobTemplates).mockResolvedValueOnce(makeRows(theme, 'row', null));

    const loaded = await loadExpeditionTheme(theme, null);

    expect(themeMobs(loaded)).toEqual(themeMobs(theme).map((mob) => ({
      ...mob,
      mobTemplateId: `row ${mob.name}`,
      hp: 777,
      stats: {
        hp: 777, maxHp: 777, attack: 31, accuracy: 31, defence: 32, magicDefence: 33,
        dodge: 34, evasion: 0, damageMin: 35, damageMax: 36, speed: 0, damageType: 'magic',
      },
    })));
    expect({ ...loaded.finalBoss, mob: null }).toEqual({ ...theme.finalBoss, mob: null });
  });

  it.each([
    ['season-1', 'first season'],
    ['season-3', 'permanent'],
    [null, 'permanent'],
  ])('uses for season %s the %s row', async (seasonId, expected) => {
    const [theme] = EXPEDITION_THEMES;
    vi.mocked(getCachedExpeditionMobTemplates).mockResolvedValueOnce([
      ...makeRows(theme, 'second season', 'season-2'),
      ...makeRows(theme, 'permanent', null),
      ...makeRows(theme, 'first season', 'season-1'),
    ]);

    const loaded = await loadExpeditionTheme(theme, seasonId);

    expect(themeMobs(loaded).map((mob) => mob.mobTemplateId))
      .toEqual(themeMobs(theme).map((mob) => `${expected} ${mob.name}`));
  });

  it('keeps the definition in code of a mob without a row', async () => {
    const [theme] = EXPEDITION_THEMES;
    vi.mocked(getCachedExpeditionMobTemplates).mockResolvedValueOnce([]);

    expect(await loadExpeditionTheme(theme, null)).toEqual(theme);
  });
});

describe('getExpeditionFighter', () => {
  // 100 HP, 5 for each of the 5 points of vitality and 34 from gear
  it.each([
    { worn: [], percent: 10, maxHp: 159 },
    { worn: ['vanguard', null], percent: 10, maxHp: 159 },
    { worn: ['vanguard', 'vanguard'], percent: 10, maxHp: 174 },
    { worn: ['vanguard', 'vanguard'], percent: 0, maxHp: 159 },
    { worn: ['vanguard', 'vanguard'], percent: 100, maxHp: 318 },
  ])('gives $maxHp HP to somebody who wears $worn when the bonus is $percent%', async ({ worn, percent, maxHp }) => {
    vi.mocked(getWornSetIds).mockResolvedValueOnce(worn);
    const numbers = { ...ORIGINAL_GAME_NUMBERS, 'EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT': percent };

    expect((await getExpeditionFighter('p1', numbers)).maxHp).toBe(maxHp);
  });

  it('counts the character level if the live numbers say so', async () => {
    vi.mocked(getWornSetIds).mockResolvedValueOnce([]);
    const numbers = { ...ORIGINAL_GAME_NUMBERS, 'HP_CONSTANTS.HP_PER_LEVEL': 1 };

    expect((await getExpeditionFighter('p1', numbers)).maxHp).toBe(159 + 12);
  });
});
