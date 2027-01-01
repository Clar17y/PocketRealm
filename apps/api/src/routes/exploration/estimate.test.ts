import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@pocketrealm/database', () => import('../../__mocks__/database.js'));
vi.mock('../../services/guildTaxService', () => ({
  getPlayerTaxRate: vi.fn().mockResolvedValue({ taxRate: 0 }),
  calculateEffectiveTurns: vi.fn((turns: number) => turns),
}));
vi.mock('../../services/worldEventService', () => ({
  getActiveZoneModifiers: vi.fn().mockResolvedValue({ mobSpawnRateMultiplier: 1 }),
}));
vi.mock('../../services/gameNumbersService', () => ({ getGameNumbers: vi.fn() }));
vi.mock('@pocketrealm/game-engine', () => ({
  estimateExploration: vi.fn().mockReturnValue({
    turns: 100,
    ambushChance: 0,
    encounterSiteChance: 0,
    resourceNodeChance: 0,
    hiddenCacheChance: 0,
    zoneExitChance: 0,
    expectedAmbushes: 0,
    expectedEncounterSites: 0,
  }),
  validateExplorationTurns: vi.fn().mockReturnValue({ valid: true }),
}));

import { mockPrisma } from '../../__test__/setup';
import { estimateRouter } from './estimate';
import { getGameNumbers } from '../../services/gameNumbersService';
import { estimateExploration } from '@pocketrealm/game-engine';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

const mockEstimateExploration = estimateExploration as ReturnType<typeof vi.fn>;
const NUMBERS = { ...ORIGINAL_GAME_NUMBERS, 'EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE': 0.003 };

function findHandler(method: string, path: string) {
  const layer = (estimateRouter as any).stack.find(
    (l: any) => l.route?.path === path && l.route?.methods[method],
  );
  if (!layer) throw new Error(`Handler not found: ${method.toUpperCase()} ${path}`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

function mockRes() {
  return {
    json: vi.fn(),
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getGameNumbers).mockResolvedValue(NUMBERS);
  mockPrisma.zone.findUnique.mockResolvedValue({
    zoneExitChance: 0.01,
  });
  mockPrisma.playerZoneDiscovery.findUnique.mockResolvedValue({
    playerId: 'p1',
    zoneId: '11111111-1111-1111-1111-111111111111',
  });
});

describe('GET /exploration/estimate', () => {
  it.each([
    [true, 1.1],
    [false, 1],
  ])('passes the shared numbers, the cache bonus and Perception into estimateExploration (premium: %s)', async (isPremium, hiddenCacheRateMultiplier) => {
    mockPrisma.player.findUnique.mockResolvedValue({
      account: { isPremium, premiumExpiresAt: new Date('2099-01-01T00:00:00.000Z') },
      attributes: { perception: 7 },
    });
    const req = {
      player: { playerId: 'p1', username: 'TestPlayer' },
      query: { turns: '100', zoneId: '11111111-1111-1111-1111-111111111111' },
    } as any;
    const res = mockRes();
    const handler = findHandler('get', '/estimate');

    await handler(req, res, vi.fn());

    expect(mockEstimateExploration).toHaveBeenCalledWith(100, NUMBERS, 0.01, {
      spawnRateMultiplier: 1,
      hiddenCacheRateMultiplier,
      perception: 7,
    });
  });

  it('rejects estimates for undiscovered zones before reading zone mechanics', async () => {
    mockPrisma.playerZoneDiscovery.findUnique.mockResolvedValue(null);
    const req = {
      player: { playerId: 'p1', username: 'TestPlayer' },
      query: { turns: '100', zoneId: '22222222-2222-2222-2222-222222222222' },
    } as any;
    const res = mockRes();
    const next = vi.fn();
    const handler = findHandler('get', '/estimate');

    await handler(req, res, next);

    expect(mockPrisma.playerZoneDiscovery.findUnique).toHaveBeenCalledWith({
      where: {
        playerId_zoneId: {
          playerId: 'p1',
          zoneId: '22222222-2222-2222-2222-222222222222',
        },
      },
      select: { zoneId: true },
    });
    expect(mockPrisma.zone.findUnique).not.toHaveBeenCalled();
    expect(mockEstimateExploration).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({
      statusCode: 403,
      code: 'ZONE_NOT_DISCOVERED',
    }));
  });
});
