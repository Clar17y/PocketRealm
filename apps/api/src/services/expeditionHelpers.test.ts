import { describe, expect, it, vi } from 'vitest';
import { EXPEDITION_THEMES } from '@pocketrealm/shared/constants/expeditionDefinitions';
import type { ExpeditionTheme } from '@pocketrealm/shared';

vi.mock('@pocketrealm/database', () => import('../__mocks__/database.js'));
vi.mock('./staticDataCacheService', () => ({ getCachedExpeditionMobTemplates: vi.fn() }));

import { loadExpeditionTheme } from './expeditionHelpers';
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
