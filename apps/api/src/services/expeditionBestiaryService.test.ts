import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mockPrisma } from '../__test__/setup';
import { getExpeditionBestiary } from './expeditionBestiaryService';

/** Kills as they are saved: for each template, and a season can have one of its own for the same mob. */
function mockKills(...kills: Array<{ templateId: string; name: string; killCount: number }>) {
  mockPrisma.playerExpeditionBestiary.findMany.mockResolvedValue(kills.map(({ templateId, killCount }) => (
    { playerId: 'player1', mobTemplateId: templateId, theme: 'spider_nest', killCount, firstEncounteredAt: new Date() }
  )));
  mockPrisma.mobTemplate.findMany.mockResolvedValue(kills.map(({ templateId, name }) => ({ id: templateId, name })));
}

async function getCavernSpider() {
  const { themes } = await getExpeditionBestiary('player1');
  return themes
    .find(({ theme }) => theme === 'spider_nest')!
    .mobs.find(({ mobTemplateId }) => mobTemplateId === 'expCavernSpider')!;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getExpeditionBestiary', () => {
  it('returns all themes with attempted=false when player has no kills', async () => {
    mockKills();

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
    mockKills({ templateId: 'template-1', name: 'Cavern Spider', killCount: 2 });

    const result = await getExpeditionBestiary('player1');

    expect(result.themes.filter(({ attempted }) => attempted).map(({ theme }) => theme)).toEqual(['spider_nest']);
  });

  it('adds up the kills of a mob in all seasons', async () => {
    mockKills(
      { templateId: 'template-1', name: 'Cavern Spider', killCount: 2 },
      { templateId: 'template-of-the-season', name: 'Cavern Spider', killCount: 1 },
      { templateId: 'template-2', name: 'Webweaver', killCount: 7 },
    );

    const mob = await getCavernSpider();

    expect(mob.killCount).toBe(3);
    expect(mockPrisma.mobTemplate.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ['template-1', 'template-of-the-season', 'template-2'] } },
    }));
  });

  it('reveals stats at 3+ kills', async () => {
    mockKills({ templateId: 'template-1', name: 'Cavern Spider', killCount: 3 });

    const mob = await getCavernSpider();

    expect(mob.stats!.hp).toBeGreaterThan(0);
    expect(mob.rotation).toBeNull();
  });

  it('reveals rotation at 5+ kills', async () => {
    mockKills({ templateId: 'template-1', name: 'Cavern Spider', killCount: 5 });

    const mob = await getCavernSpider();

    expect(mob.stats).not.toBeNull();
    expect(mob.rotation!.length).toBeGreaterThan(0);
  });
});
