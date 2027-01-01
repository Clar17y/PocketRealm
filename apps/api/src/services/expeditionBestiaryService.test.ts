import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockPrisma } from '../__test__/setup';

vi.mock('./staticDataCacheService', () => ({ getCachedExpeditionMobTemplates: vi.fn() }));

import { getExpeditionBestiary } from './expeditionBestiaryService';
import { getCachedExpeditionMobTemplates } from './staticDataCacheService';

type MobTemplateRow = Awaited<ReturnType<typeof getCachedExpeditionMobTemplates>>[number];

const numbers = { magicDefence: 3, evasion: 4, damageMin: 5, damageMax: 6, damageType: 'physical' };

/** The permanent realm and one season have templates of their own for the same mob. */
const templates = [
  { ...numbers, id: 'spider', seasonId: null, name: 'Cavern Spider', hp: 501, accuracy: 51, defence: 52 },
  { ...numbers, id: 'spider-season-1', seasonId: 'season-1', name: 'Cavern Spider', hp: 601, accuracy: 61, defence: 62 },
  { ...numbers, id: 'webweaver', seasonId: null, name: 'Webweaver', hp: 701, accuracy: 71, defence: 72 },
] as MobTemplateRow[];

function mockKills(kills: Record<string, number>, seasonId: string | null = null) {
  mockPrisma.player.findUnique.mockResolvedValue({ seasonId });
  mockPrisma.playerExpeditionBestiary.findMany.mockResolvedValue(Object.entries(kills).map(([mobTemplateId, killCount]) => (
    { playerId: 'player1', mobTemplateId, theme: 'spider_nest', killCount, firstEncounteredAt: new Date() }
  )));
}

async function getCavernSpider() {
  const { themes } = await getExpeditionBestiary('player1');
  return themes
    .find(({ theme }) => theme === 'spider_nest')!
    .mobs.find(({ mobTemplateId }) => mobTemplateId === 'expCavernSpider')!;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCachedExpeditionMobTemplates).mockResolvedValue(templates);
});

describe('getExpeditionBestiary', () => {
  it('returns all themes with attempted=false when player has no kills', async () => {
    mockKills({});

    const result = await getExpeditionBestiary('player1');

    expect(result.themes).toHaveLength(4);
    expect(result.themes.every(({ attempted }) => !attempted)).toBe(true);
    expect(result.themes[0].mobs.length).toBeGreaterThan(0);
    result.themes[0].mobs.forEach((mob) => {
      expect(mob.killCount).toBe(0);
      expect(mob.stats).toBeNull();
      expect(mob.rotation).toBeNull();
    });
  });

  it('marks theme as attempted when player has kills in it', async () => {
    mockKills({ spider: 2 });

    const result = await getExpeditionBestiary('player1');

    expect(result.themes.filter(({ attempted }) => attempted).map(({ theme }) => theme)).toEqual(['spider_nest']);
  });

  it('adds up the kills of a mob in all seasons', async () => {
    mockKills({ spider: 2, 'spider-season-1': 1, webweaver: 7 });

    const mob = await getCavernSpider();

    expect(mob.killCount).toBe(3);
  });

  it.each([
    [null, { hp: 501, attack: 51, defence: 52 }],
    ['season-1', { hp: 601, attack: 61, defence: 62 }],
    ['season-2', { hp: 501, attack: 51, defence: 52 }],
  ])('reveals at 3+ kills the stats that the mob has in season %s', async (seasonId, stats) => {
    mockKills({ spider: 3 }, seasonId);

    const mob = await getCavernSpider();

    expect(mob.stats).toEqual(stats);
    expect(mob.rotation).toBeNull();
  });

  it('reveals rotation at 5+ kills', async () => {
    mockKills({ spider: 5 });

    const mob = await getCavernSpider();

    expect(mob.stats).not.toBeNull();
    expect(mob.rotation!.length).toBeGreaterThan(0);
  });
});
