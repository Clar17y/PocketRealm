import { Router } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { formatEncounterMobDisplayName, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

const databaseMocks = vi.hoisted(() => ({
  prisma: {
    encounterSite: {
      findMany: vi.fn(),
    },
    mobTemplate: {
      findMany: vi.fn(),
    },
    player: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    itemTemplate: {
      findMany: vi.fn(),
    },
  },
}));

const combatHelperMocks = vi.hoisted(() => ({
  listEncounterSitesQuerySchema: {
    safeParse: vi.fn(),
  },
  applyEncounterSiteDecayInMemory: vi.fn(),
  applyEncounterSiteDecayAndPersist: vi.fn(),
  countEncounterSiteState: vi.fn(),
  parseEncounterSiteMobs: vi.fn(),
}));

const encounterSiteCombatMocks = vi.hoisted(() => ({
  autoResolveEncounterRoom: vi.fn(),
  startManualEncounterRoom: vi.fn(),
  resolveManualEncounterRound: vi.fn(),
  clearManualCombatSession: vi.fn(),
  isManualCombatSessionPersistenceError: vi.fn(),
  isSiteUnavailable: vi.fn(),
  parseEncounterMobSlot: vi.fn(),
}));

vi.mock('@pocketrealm/database', () => ({
  prisma: databaseMocks.prisma,
}));

vi.mock('../../middleware/seasonGuard', () => ({
  requireActiveSeason: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()),
}));

const worldEventMocks = vi.hoisted(() => ({
  computeZoneModifiers: vi.fn(),
  filterEventModifiers: vi.fn(),
  getActiveEventsForZone: vi.fn(),
  getActiveWorldWideEvents: vi.fn(),
}));

vi.mock('../../services/worldEventService', () => worldEventMocks);

const gameNumbersMocks = vi.hoisted(() => ({ getGameNumbers: vi.fn() }));

vi.mock('../../services/gameNumbersService', () => gameNumbersMocks);

vi.mock('../../services/combat/helpers', async (importOriginal) => {
  const { getAllAliveMobsInRoom } = await importOriginal<typeof import('../../services/combat/helpers')>();
  return { ...combatHelperMocks, getAllAliveMobsInRoom };
});

const encounterSiteMobRoleMocks = vi.hoisted(() => ({
  buildEncounterSiteMobPreview: vi.fn(),
}));

vi.mock('../../services/encounterSiteMobRoleService', () => encounterSiteMobRoleMocks);

vi.mock('../../services/encounterSiteCombatService', () => encounterSiteCombatMocks);

vi.mock('../../services/stateUpdateHelpers.js', () => ({
  buildStateUpdates: vi.fn(),
  mergeLootIntoStateUpdates: vi.fn(),
}));

import { buildStateUpdates, mergeLootIntoStateUpdates } from '../../services/stateUpdateHelpers';
import { registerSiteRoutes } from './sites';

type TestHandler = (req: unknown, res: unknown, next: unknown) => void | Promise<void>;
type RouteLayer = {
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: Array<{ handle: TestHandler }>;
  };
};

function findHandler(router: Router, method: string, path: string) {
  const stack = (router as unknown as { stack: RouteLayer[] }).stack;
  const layer = stack.find(
    (l) => l.route?.path === path && l.route?.methods[method],
  );
  if (!layer?.route) throw new Error(`No ${method.toUpperCase()} ${path} handler found`);
  const handlers = layer.route.stack.map((s) => s.handle);
  return handlers[handlers.length - 1];
}

function mockRes() {
  const res = {} as {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

const playerId = 'player-1';
const millbrookZoneId = '10000000-0000-4000-8000-000000000001';
const forestZoneId = '10000000-0000-4000-8000-000000000002';
const thornwallZoneId = '10000000-0000-4000-8000-000000000003';
const wolfFamilyId = '20000000-0000-4000-8000-000000000001';
const spiderFamilyId = '20000000-0000-4000-8000-000000000002';
const wolfMobTemplateId = '30000000-0000-4000-8000-000000000001';
const spiderMobTemplateId = '30000000-0000-4000-8000-000000000002';

type EncounterSiteFindManyArgs = {
  where?: {
    playerId?: string;
    zoneId?: string;
    mobFamilyId?: string;
  };
};

type EncounterSiteRow = {
  id: string;
  playerId: string;
  zoneId: string;
  mobFamilyId: string;
  name: string;
  size: string;
  discoveredAt: Date;
  mobs: unknown;
  currentRoom: number;
  totalRooms: number;
  zone: { name: string };
  mobFamily: { id: string; name: string };
};

function buildEncounterSiteRow(overrides: Partial<EncounterSiteRow>): EncounterSiteRow {
  return {
    id: 'site-1',
    playerId,
    zoneId: forestZoneId,
    mobFamilyId: wolfFamilyId,
    name: 'Wolf Den',
    size: 'large',
    discoveredAt: new Date('2026-05-19T22:06:32.628Z'),
    mobs: {
      mobs: [{
        slot: 1,
        mobTemplateId: wolfMobTemplateId,
        role: 'trash',
        prefix: null,
        status: 'alive',
        room: 1,
      }],
    },
    currentRoom: 1,
    totalRooms: 1,
    zone: { name: 'Forest Edge' },
    mobFamily: { id: wolfFamilyId, name: 'Wolves' },
    ...overrides,
  };
}

function mockEncounterSiteRows(rows: EncounterSiteRow[]) {
  databaseMocks.prisma.encounterSite.findMany.mockImplementation(async (args: EncounterSiteFindManyArgs) => {
    const where = args.where ?? {};
    return rows.filter((row) => (
      (!where.playerId || row.playerId === where.playerId) &&
      (!where.zoneId || row.zoneId === where.zoneId) &&
      (!where.mobFamilyId || row.mobFamilyId === where.mobFamilyId)
    ));
  });
}

function mockSiteDecay(mobTemplateIdBySiteId: Map<string, string>) {
  combatHelperMocks.applyEncounterSiteDecayAndPersist.mockImplementation(async ({ id }: { id: string }) => {
    const mobTemplateId = mobTemplateIdBySiteId.get(id) ?? wolfMobTemplateId;
    return {
      mobs: [{
        slot: 1,
        mobTemplateId,
        role: 'trash',
        prefix: null,
        status: 'alive',
        room: 1,
      }],
      state: {
        total: 1,
        alive: 1,
        defeated: 0,
        decayed: 0,
      },
      nextMob: {
        mobTemplateId,
        role: 'trash',
        prefix: null,
      },
    };
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  gameNumbersMocks.getGameNumbers.mockResolvedValue({ ...ORIGINAL_GAME_NUMBERS, 'COMBAT_CONSTANTS.ENCOUNTER_TURN_COST': 70 });
  databaseMocks.prisma.player.findUnique.mockResolvedValue({
    currentZoneId: millbrookZoneId,
    currentZone: { id: millbrookZoneId, name: 'Millbrook' },
  });
  databaseMocks.prisma.player.update.mockResolvedValue({});
  databaseMocks.prisma.mobTemplate.findMany.mockResolvedValue([
    { id: wolfMobTemplateId, name: 'Wolf', hp: 22 },
    { id: spiderMobTemplateId, name: 'Spider', hp: 18 },
  ]);
  combatHelperMocks.parseEncounterSiteMobs.mockImplementation((raw: { mobs?: unknown[] } | null | undefined) => (
    Array.isArray(raw?.mobs) ? raw.mobs : []
  ));
  combatHelperMocks.applyEncounterSiteDecayInMemory.mockImplementation((mobs: unknown[]) => ({
    mobs,
    changed: false,
  }));
  combatHelperMocks.countEncounterSiteState.mockImplementation((mobs: Array<{ status?: string }>) => ({
    total: mobs.length,
    alive: mobs.filter((mob) => mob.status === 'alive').length,
    defeated: mobs.filter((mob) => mob.status === 'defeated').length,
    decayed: mobs.filter((mob) => mob.status === 'decayed').length,
  }));
  worldEventMocks.getActiveWorldWideEvents.mockResolvedValue([]);
  worldEventMocks.getActiveEventsForZone.mockResolvedValue([]);
  worldEventMocks.filterEventModifiers.mockReturnValue([]);
  worldEventMocks.computeZoneModifiers.mockReturnValue({ mobHpMultiplier: 1 });
  encounterSiteMobRoleMocks.buildEncounterSiteMobPreview.mockImplementation((
    mob: { slot: number; role: string; prefix: string | null },
    template: { name?: string; hp?: number } | undefined,
  ) => ({
    slot: mob.slot,
    name: template?.name ?? 'Unknown',
    prefix: mob.prefix,
    role: mob.role,
    hp: template?.hp ?? 1,
    maxHp: template?.hp ?? 1,
  }));
  encounterSiteCombatMocks.isManualCombatSessionPersistenceError.mockReturnValue(false);
});

describe('encounter site route helpers', () => {
  it('includes promoted roles in encounter-site mob display names', () => {
    expect(formatEncounterMobDisplayName({
      name: 'Web Spinner',
      prefix: 'gigantic',
      role: 'mini_boss',
    })).toBe('Gigantic Mini-Boss Web Spinner');
  });
});

describe('GET /combat/sites', () => {
  it('multiplies the shared price of a fight by the living mobs', async () => {
    const router = Router();
    registerSiteRoutes(router);
    mockEncounterSiteRows([buildEncounterSiteRow({})]);
    combatHelperMocks.applyEncounterSiteDecayAndPersist.mockResolvedValue({
      mobs: ['alive', 'defeated', 'alive'].map((status, slot) => ({
        slot,
        mobTemplateId: wolfMobTemplateId,
        role: 'trash',
        prefix: null,
        status,
        room: 1,
      })),
      state: { total: 3, alive: 2, defeated: 1, decayed: 0 },
      nextMob: null,
    });
    combatHelperMocks.listEncounterSitesQuerySchema.safeParse.mockReturnValue({
      success: true,
      data: { sort: 'danger', page: 1, pageSize: 8 },
    });
    const res = mockRes();
    const next = vi.fn();

    await findHandler(router, 'get', '/sites')({ query: {}, player: { playerId, username: 'Tester' } }, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      encounterSites: [expect.objectContaining({ aliveMobs: 2, totalTurnCost: 140 })],
    }));
  });

  it('lists the living monsters of the room as they stand in the fight, the strongest last', async () => {
    const router = Router();
    registerSiteRoutes(router);
    mockEncounterSiteRows([buildEncounterSiteRow({})]);
    const makeMob = (slot: number, role: string, more = {}) => (
      { slot, mobTemplateId: wolfMobTemplateId, role, prefix: null, status: 'alive', room: 1, ...more }
    );
    combatHelperMocks.applyEncounterSiteDecayAndPersist.mockResolvedValue({
      mobs: [
        makeMob(0, 'elite'), makeMob(1, 'trash', { status: 'defeated' }), makeMob(2, 'trash'), makeMob(3, 'trash', { room: 2 }),
      ],
      state: { total: 4, alive: 3, defeated: 1, decayed: 0 },
      nextMob: null,
    });
    combatHelperMocks.listEncounterSitesQuerySchema.safeParse.mockReturnValue({
      success: true,
      data: { sort: 'danger', page: 1, pageSize: 8 },
    });
    const res = mockRes();

    await findHandler(router, 'get', '/sites')({ query: {}, player: { playerId, username: 'Tester' } }, res, vi.fn());

    const [site] = res.json.mock.calls[0][0].encounterSites;
    expect(site.currentRoomMobs.map(({ slot }: { slot: number }) => slot)).toEqual([2, 0]);
  });

  it('keeps other discovered zones available when the current-zone filter has no matches', async () => {
    const router = Router();
    registerSiteRoutes(router);
    const forestSite = buildEncounterSiteRow({ id: 'site-forest' });
    mockEncounterSiteRows([forestSite]);
    combatHelperMocks.listEncounterSitesQuerySchema.safeParse.mockReturnValue({
      success: true,
      data: {
        zoneId: millbrookZoneId,
        sort: 'danger',
        page: 1,
        pageSize: 8,
      },
    });

    const req = {
      query: { zoneId: millbrookZoneId },
      player: { playerId, username: 'Tester' },
    };
    const res = mockRes();
    const next = vi.fn();

    const handler = findHandler(router, 'get', '/sites');
    await handler(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      encounterSites: [],
      pagination: expect.objectContaining({
        total: 0,
      }),
      filters: {
        zones: [
          { id: forestZoneId, name: 'Forest Edge' },
          { id: millbrookZoneId, name: 'Millbrook' },
        ],
        mobFamilies: [
          { id: wolfFamilyId, name: 'Wolves' },
        ],
      },
    }));
    expect(combatHelperMocks.applyEncounterSiteDecayAndPersist).not.toHaveBeenCalled();
  });

  it('does not add an inactive non-current selected zone to filter metadata', async () => {
    const router = Router();
    registerSiteRoutes(router);
    const forestSite = buildEncounterSiteRow({ id: 'site-forest' });
    mockEncounterSiteRows([forestSite]);
    combatHelperMocks.listEncounterSitesQuerySchema.safeParse.mockReturnValue({
      success: true,
      data: {
        zoneId: thornwallZoneId,
        sort: 'danger',
        page: 1,
        pageSize: 8,
      },
    });

    const req = {
      query: { zoneId: thornwallZoneId },
      player: { playerId, username: 'Tester' },
    };
    const res = mockRes();
    const next = vi.fn();

    const handler = findHandler(router, 'get', '/sites');
    await handler(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      encounterSites: [],
      filters: expect.objectContaining({
        zones: [
          { id: forestZoneId, name: 'Forest Edge' },
        ],
      }),
    }));
  });

  it('filters encounter-site results to the selected zone while retaining all discovered zone filters', async () => {
    const router = Router();
    registerSiteRoutes(router);
    const millbrookSite = buildEncounterSiteRow({
      id: 'site-millbrook',
      zoneId: millbrookZoneId,
      name: 'Spider Cellar',
      mobFamilyId: spiderFamilyId,
      zone: { name: 'Millbrook' },
      mobFamily: { id: spiderFamilyId, name: 'Spiders' },
      discoveredAt: new Date('2026-05-20T22:06:32.628Z'),
    });
    const forestSite = buildEncounterSiteRow({ id: 'site-forest' });
    mockEncounterSiteRows([millbrookSite, forestSite]);
    mockSiteDecay(new Map([
      [millbrookSite.id, spiderMobTemplateId],
      [forestSite.id, wolfMobTemplateId],
    ]));
    combatHelperMocks.listEncounterSitesQuerySchema.safeParse.mockReturnValue({
      success: true,
      data: {
        zoneId: millbrookZoneId,
        sort: 'danger',
        page: 1,
        pageSize: 8,
      },
    });

    const req = {
      query: { zoneId: millbrookZoneId },
      player: { playerId, username: 'Tester' },
    };
    const res = mockRes();
    const next = vi.fn();

    const handler = findHandler(router, 'get', '/sites');
    await handler(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      encounterSites: [
        expect.objectContaining({
          encounterSiteId: millbrookSite.id,
          zoneId: millbrookZoneId,
          siteName: 'Spider Cellar',
        }),
      ],
      pagination: expect.objectContaining({
        total: 1,
      }),
      filters: {
        zones: [
          { id: forestZoneId, name: 'Forest Edge' },
          { id: millbrookZoneId, name: 'Millbrook' },
        ],
        mobFamilies: [
          { id: spiderFamilyId, name: 'Spiders' },
          { id: wolfFamilyId, name: 'Wolves' },
        ],
      },
    }));
  });

  it('returns other-zone sites with scoped pagination after the zone filter changes', async () => {
    const router = Router();
    registerSiteRoutes(router);
    const millbrookSite = buildEncounterSiteRow({
      id: 'site-millbrook',
      zoneId: millbrookZoneId,
      name: 'Spider Cellar',
      mobFamilyId: spiderFamilyId,
      zone: { name: 'Millbrook' },
      mobFamily: { id: spiderFamilyId, name: 'Spiders' },
      discoveredAt: new Date('2026-05-20T22:06:32.628Z'),
    });
    const forestSite = buildEncounterSiteRow({ id: 'site-forest' });
    mockEncounterSiteRows([millbrookSite, forestSite]);
    mockSiteDecay(new Map([
      [millbrookSite.id, spiderMobTemplateId],
      [forestSite.id, wolfMobTemplateId],
    ]));
    combatHelperMocks.listEncounterSitesQuerySchema.safeParse.mockReturnValue({
      success: true,
      data: {
        zoneId: forestZoneId,
        sort: 'danger',
        page: 1,
        pageSize: 8,
      },
    });

    const req = {
      query: { zoneId: forestZoneId },
      player: { playerId, username: 'Tester' },
    };
    const res = mockRes();
    const next = vi.fn();

    const handler = findHandler(router, 'get', '/sites');
    await handler(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      encounterSites: [
        expect.objectContaining({
          encounterSiteId: forestSite.id,
          zoneId: forestZoneId,
          siteName: 'Wolf Den',
        }),
      ],
      pagination: expect.objectContaining({
        total: 1,
      }),
      filters: {
        zones: [
          { id: forestZoneId, name: 'Forest Edge' },
          { id: millbrookZoneId, name: 'Millbrook' },
        ],
        mobFamilies: [
          { id: spiderFamilyId, name: 'Spiders' },
          { id: wolfFamilyId, name: 'Wolves' },
        ],
      },
    }));
  });
});

describe('POST /combat/sites/:id/start-room', () => {
  it('clears the encounter lockout when manual session startup fails', async () => {
    const router = Router();
    registerSiteRoutes(router);
    const siteId = '8d0b93ac-3f3b-4de9-8cef-ea7066a12261';
    const error = new Error('Combat session storage is unavailable. Try again shortly.');
    encounterSiteCombatMocks.startManualEncounterRoom.mockRejectedValueOnce(error);
    encounterSiteCombatMocks.isManualCombatSessionPersistenceError.mockReturnValueOnce(true);

    const req = {
      params: { id: siteId },
      player: { playerId: 'player-1', username: 'Tester' },
      body: {},
    };
    const res = mockRes();
    const next = vi.fn();

    const handler = findHandler(router, 'post', '/sites/:id/start-room');
    await handler(req, res, next);

    expect(databaseMocks.prisma.player.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'player-1' },
      data: { activeEncounterSiteId: siteId },
    });
    expect(databaseMocks.prisma.player.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'player-1' },
      data: { activeEncounterSiteId: null },
    });
    expect(next).toHaveBeenCalledWith(error);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('preserves the encounter lockout when manual session startup fails before persistence', async () => {
    const router = Router();
    registerSiteRoutes(router);
    const siteId = '8d0b93ac-3f3b-4de9-8cef-ea7066a12261';
    const error = new Error('Combat session storage is unavailable. Try again shortly.');
    encounterSiteCombatMocks.startManualEncounterRoom.mockRejectedValueOnce(error);

    const req = {
      params: { id: siteId },
      player: { playerId: 'player-1', username: 'Tester' },
      body: {},
    };
    const res = mockRes();
    const next = vi.fn();

    const handler = findHandler(router, 'post', '/sites/:id/start-room');
    await handler(req, res, next);

    expect(databaseMocks.prisma.player.update).toHaveBeenCalledTimes(1);
    expect(databaseMocks.prisma.player.update).toHaveBeenCalledWith({
      where: { id: 'player-1' },
      data: { activeEncounterSiteId: siteId },
    });
    expect(encounterSiteCombatMocks.isManualCombatSessionPersistenceError).toHaveBeenCalledWith(error);
    expect(next).toHaveBeenCalledWith(error);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('a fight at an encounter site', () => {
  const siteId = '8d0b93ac-3f3b-4de9-8cef-ea7066a12261';
  const playerState = { hp: 80, maxHp: 100, stamina: 5, maxStamina: 50, mana: 0, maxMana: 20, activeEffects: [] };
  const round = {
    roundNumber: 2,
    log: { round: 2 },
    mobStates: [
      { slot: 1, hp: 0, maxHp: 20, alive: false, activeEffects: [] },
      { slot: 2, hp: 9, maxHp: 20, alive: true, activeEffects: [] },
    ],
    playerState,
  };
  const initialMobs = [{ slot: 1, role: 'elite' }, { slot: 2, role: 'trash' }];
  const end = {
    outcome: 'site_cleared',
    completionRewards: {
      chestRarity: 'rare', recipeUnlocked: null, newItemIds: ['pelt'], updatedItemIds: ['fang'],
      loot: [{ itemTemplateId: 'pelt-template', quantity: 2 }],
    },
    pendingLootSessionId: 'pending-1',
    xpGrants: [],
    questProgress: [{ questId: 'wolves' }],
    durabilityDamagedItemIds: ['sword'],
    fleeResult: null,
    respawnedTo: null,
  };
  const chestReward = { rarity: 'rare', materials: [{ itemTemplateId: 'pelt-template', name: 'Pelt', quantity: 2 }], recipe: null };

  beforeEach(() => {
    databaseMocks.prisma.itemTemplate.findMany.mockResolvedValue([{ id: 'pelt-template', name: 'Pelt' }]);
    vi.mocked(buildStateUpdates).mockResolvedValue({ hp: {} } as never);
  });

  async function post(action: string, body?: object) {
    const router = Router();
    registerSiteRoutes(router);
    const res = mockRes();
    const next = vi.fn();
    await findHandler(router, 'post', `/sites/:id/${action}`)(
      { params: { id: siteId }, player: { playerId, username: 'Tester' }, body }, res, next,
    );
    return { answer: res.json.mock.calls[0]?.[0], error: next.mock.calls[0]?.[0] };
  }

  const lockouts = () => databaseMocks.prisma.player.update.mock.calls.map(([{ data }]) => data.activeEncounterSiteId);

  it('stands open with everything that the player can decide by', async () => {
    const view = { currentRoom: 1, roundNumber: 0, mobs: [], nextAction: { actionId: 'defend' }, potions: { hp: 2 } };
    encounterSiteCombatMocks.startManualEncounterRoom.mockResolvedValue({ view });

    expect((await post('start-room')).answer).toEqual(view);
    expect(lockouts()).toEqual([siteId]);
  });

  it('pays the chest at once if the monsters have gone', async () => {
    encounterSiteCombatMocks.startManualEncounterRoom.mockResolvedValue({ end });

    expect((await post('start-room')).answer).toEqual({
      siteAutoCleared: true, chestReward, pendingLootSessionId: 'pending-1', stateUpdates: { activeEncounterSiteId: null },
    });
    expect(mergeLootIntoStateUpdates).toHaveBeenCalledWith(playerId, ['pelt'], ['fang'], expect.anything());
    expect(lockouts()).toEqual([siteId, null]);
  });

  it.each([
    [undefined, {}],
    [{ action: 'template' }, {}],
    [{ action: 'counter', targetMobSlot: 2 }, { action: 'counter', targetMobSlot: 2 }],
  ])('takes the decision %j', async (body, choice) => {
    encounterSiteCombatMocks.resolveManualEncounterRound.mockResolvedValue({ round, initialMobs, byHand: false });

    await post('round', body);

    expect(encounterSiteCombatMocks.resolveManualEncounterRound).toHaveBeenCalledExactlyOnceWith(playerId, siteId, choice);
  });

  it.each([{ action: '' }, { action: 'x'.repeat(65) }, { targetMobSlot: 1.5 }])('refuses the decision %j', async (body) => {
    expect((await post('round', body)).error).toBeInstanceOf(ZodError);
    expect(encounterSiteCombatMocks.resolveManualEncounterRound).not.toHaveBeenCalled();
  });

  it('goes on after a round, without those that have fallen', async () => {
    const next = { byHand: true, nextAction: { actionId: 'defend' }, potions: { hp: 1 } };
    encounterSiteCombatMocks.resolveManualEncounterRound.mockResolvedValue({ round, initialMobs, byHand: true, next });

    expect((await post('round')).answer).toEqual({
      roundNumber: 2,
      roundLog: round.log,
      mobStates: [{ slot: 2, role: 'trash', hp: 9, maxHp: 20, alive: true, activeEffects: [] }],
      playerState,
      outcome: 'ongoing',
      defeated: false,
      roomCleared: false,
      siteCleared: false,
      fleeResult: null,
      respawnedTo: null,
      ...next,
    });
    expect(lockouts()).toEqual([]);
  });

  it('ends with its last round', async () => {
    encounterSiteCombatMocks.resolveManualEncounterRound.mockResolvedValue({ round, initialMobs, byHand: true, end });

    const { answer } = await post('round');

    expect(answer).toMatchObject({
      outcome: 'cleared', defeated: false, roomCleared: true, siteCleared: true, byHand: true, chestReward,
      pendingLootSessionId: 'pending-1', questProgress: end.questProgress, stateUpdates: { hp: {}, activeEncounterSiteId: null },
    });
    expect(answer).not.toHaveProperty('nextAction');
    expect(mergeLootIntoStateUpdates).toHaveBeenCalledWith(playerId, ['pelt'], ['fang', 'sword'], answer.stateUpdates);
    expect(lockouts()).toEqual([null]);
  });

  it('takes a player who has lost to the town where they wake up', async () => {
    const respawnedTo = { townId: millbrookZoneId, townName: 'Millbrook' };
    encounterSiteCombatMocks.resolveManualEncounterRound.mockResolvedValue({
      round, initialMobs, byHand: false, end: { ...end, outcome: 'defeated', completionRewards: null, respawnedTo },
    });

    expect((await post('round')).answer).toMatchObject({
      outcome: 'defeated', defeated: true, roomCleared: false, siteCleared: false, respawnedTo,
      stateUpdates: { currentZoneId: millbrookZoneId },
    });
  });

  it('shows every round when the template plays the rest', async () => {
    const fight = { rounds: [round], telegraphs: [], initialMobs, byHand: true };
    encounterSiteCombatMocks.autoResolveEncounterRoom.mockResolvedValue({ ...end, ...fight });

    expect((await post('auto-resolve')).answer).toEqual({
      outcome: 'site_cleared', ...fight, chestReward, pendingLootSessionId: 'pending-1', questProgress: end.questProgress,
      fleeResult: null, respawnedTo: null, stateUpdates: { hp: {}, activeEncounterSiteId: null },
    });
    expect(lockouts()).toEqual([siteId, null]);
  });
});

describe('a fight whose room has ended in another request', () => {
  const siteId = '8d0b93ac-3f3b-4de9-8cef-ea7066a12261';
  const error = new Error('Encounter site is no longer available');
  const lockouts = () => databaseMocks.prisma.player.update.mock.calls.map(([{ data }]) => data.activeEncounterSiteId);

  async function request(path: string) {
    const router = Router();
    registerSiteRoutes(router);
    const next = vi.fn();
    await findHandler(router, 'post', path)({ params: { id: siteId }, player: { playerId: 'player-1', username: 'Tester' }, body: {} }, mockRes(), next);
    expect(next).toHaveBeenCalledExactlyOnceWith(error);
  }

  it('leaves the lockout to the faster request at the start of a room', async () => {
    encounterSiteCombatMocks.startManualEncounterRoom.mockRejectedValueOnce(error);
    encounterSiteCombatMocks.isSiteUnavailable.mockReturnValue(true);

    await request('/sites/:id/start-room');
    expect(lockouts()).toEqual([siteId]);
  });

  it.each([
    [true, [null]],
    [false, []],
  ])('frees the player after its last round: %s', async (isUnavailable, expected) => {
    encounterSiteCombatMocks.resolveManualEncounterRound.mockRejectedValueOnce(error);
    encounterSiteCombatMocks.isSiteUnavailable.mockReturnValueOnce(isUnavailable);

    await request('/sites/:id/round');
    expect(encounterSiteCombatMocks.isSiteUnavailable).toHaveBeenCalledExactlyOnceWith(error);
    expect(lockouts()).toEqual(expected);
  });
});
