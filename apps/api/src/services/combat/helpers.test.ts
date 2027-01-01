import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EncounterMobSlot } from '@pocketrealm/shared';

import { mockPrisma } from '../../__test__/setup';
import { applyEncounterSiteDecayAndPersist, getAllAliveMobsInRoom, parseEncounterSiteMobs } from './helpers';

describe('parseEncounterSiteMobs', () => {
  it('parses current mini_boss roles', () => {
    const mobs = parseEncounterSiteMobs({
      mobs: [
        {
          slot: 1,
          mobTemplateId: 'mob-1',
          role: 'mini_boss',
          status: 'alive',
          prefix: null,
          room: 3,
        },
      ],
    });

    expect(mobs).toEqual([
      {
        slot: 1,
        mobTemplateId: 'mob-1',
        role: 'mini_boss',
        status: 'alive',
        prefix: null,
        room: 3,
      },
    ]);
  });

  it('normalizes legacy boss roles to mini_boss', () => {
    const mobs = parseEncounterSiteMobs({
      mobs: [
        {
          slot: 2,
          mobTemplateId: 'mob-2',
          role: 'boss',
          status: 'alive',
          prefix: 'gigantic',
          room: 4,
        },
      ],
    });

    expect(mobs[0]?.role).toBe('mini_boss');
    expect(mobs[0]?.prefix).toBe('gigantic');
  });

  it('rejects invalid role values', () => {
    const mobs = parseEncounterSiteMobs({
      mobs: [
        {
          slot: 1,
          mobTemplateId: 'mob-1',
          role: 'final_boss',
          status: 'alive',
          prefix: null,
          room: 1,
        },
      ],
    });

    expect(mobs).toEqual([]);
  });
});

describe('getAllAliveMobsInRoom', () => {
  it('orders alive room mobs by role pressure before slot number', () => {
    const mobs = parseEncounterSiteMobs({
      mobs: [
        { slot: 3, mobTemplateId: 'mob-3', role: 'mini_boss', status: 'alive', prefix: null, room: 1 },
        { slot: 2, mobTemplateId: 'mob-2', role: 'elite', status: 'alive', prefix: null, room: 1 },
        { slot: 1, mobTemplateId: 'mob-1', role: 'trash', status: 'alive', prefix: null, room: 1 },
        { slot: 0, mobTemplateId: 'mob-0', role: 'trash', status: 'defeated', prefix: null, room: 1 },
      ],
    });

    expect(getAllAliveMobsInRoom(mobs, 1).map((mob) => mob.role)).toEqual([
      'trash',
      'elite',
      'mini_boss',
    ]);
  });
});

describe('applyEncounterSiteDecayAndPersist', () => {
  const discoveredAt = new Date('2026-01-01T00:00:00Z');
  const afterHours = (hours: number) => new Date(discoveredAt.getTime() + hours * 60 * 60 * 1000);
  const mobs = (...states: EncounterMobSlot['status'][]) => ({
    mobs: states.map((status, slot) => ({ slot, mobTemplateId: 'wolf', role: 'trash', status, prefix: null, room: 1 })),
  });
  const site = (...states: EncounterMobSlot['status'][]) => ({ id: 'site-1', playerId: 'p1', discoveredAt, mobs: mobs(...states) });

  /** What a fight that ends meanwhile makes of the site. */
  function mockHeldSite(row: { mobs: unknown } | null) {
    mockPrisma.encounterSite.findFirst.mockImplementation(async () => (mockPrisma.$queryRaw.mock.calls.length > 0 ? row : site('alive')));
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('saves nothing while nobody has decayed since the last time', async () => {
    const result = await applyEncounterSiteDecayAndPersist(site('decayed', 'defeated', 'alive'), afterHours(7));

    expect(result).toMatchObject({ state: { alive: 1, defeated: 1, decayed: 1 }, nextMob: { slot: 2 } });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('starts from the held site, so nobody whom a fight has defeated meanwhile comes back', async () => {
    mockHeldSite({ mobs: mobs('defeated', 'defeated', 'alive', 'alive') });

    const result = await applyEncounterSiteDecayAndPersist(site('alive', 'alive', 'alive', 'alive'), afterHours(4));

    const left = mobs('defeated', 'defeated', 'decayed', 'alive');
    expect(result).toMatchObject({ mobs: left.mobs, state: { alive: 1, defeated: 2, decayed: 1 }, nextMob: { slot: 3 } });
    expect(mockPrisma.$queryRaw.mock.calls.map(([, held]: unknown[]) => held)).toEqual(['site-1']);
    expect(mockPrisma.encounterSite.update).toHaveBeenCalledExactlyOnceWith({ where: { id: 'site-1' }, data: { mobs: left } });
    expect(mockPrisma.encounterSite.deleteMany).not.toHaveBeenCalled();
  });

  it('saves nothing if the held site has decayed as far already', async () => {
    mockHeldSite({ mobs: mobs('decayed', 'defeated', 'alive') });

    const result = await applyEncounterSiteDecayAndPersist(site('alive', 'alive', 'alive'), afterHours(4));

    expect(result).toMatchObject({ state: { alive: 1, defeated: 1, decayed: 1 } });
    expect(mockPrisma.encounterSite.update).not.toHaveBeenCalled();
    expect(mockPrisma.encounterSite.deleteMany).not.toHaveBeenCalled();
  });

  it.each([
    ['the last one decays', site('defeated', 'alive'), { mobs: mobs('defeated', 'alive') }],
    ['the last one was defeated meanwhile', site('alive', 'alive'), { mobs: mobs('defeated', 'defeated') }],
    ['nobody was left', site('defeated'), { mobs: mobs('defeated') }],
    ['it holds no mobs', site(), { mobs: mobs() }],
    ['it is gone already', site('alive', 'alive'), null],
  ])('deletes the site if %s', async (_name, read, held) => {
    mockHeldSite(held);

    expect(await applyEncounterSiteDecayAndPersist(read, afterHours(4))).toBeNull();
    expect(mockPrisma.encounterSite.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { id: 'site-1', playerId: 'p1' } });
    expect(mockPrisma.encounterSite.update).not.toHaveBeenCalled();
  });
});
