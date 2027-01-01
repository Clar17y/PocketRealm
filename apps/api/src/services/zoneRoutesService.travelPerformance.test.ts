import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@pocketrealm/database', () => import('../__mocks__/database.js'));
vi.mock('@pocketrealm/game-engine', () => ({
  applyMobPrefix: vi.fn((mob: Record<string, unknown>) => ({
    ...mob,
    mobPrefix: null,
    mobDisplayName: mob.name,
  })),
  buildPlayerCombatStats: vi.fn(() => ({ damageMin: 1, damageMax: 3, defence: 1 })),
  filterAndWeightMobsByTier: vi.fn((mobs: unknown[]) => mobs),
  mobToTemplateCombatant: vi.fn((mob: Record<string, unknown>) => ({ id: 'mob-1', mob })),
  pickWeighted: vi.fn(),
  rollNormalExplorationMobRole: vi.fn(() => 'trash'),
  rollMobPrefix: vi.fn(() => null),
  runTemplateCombat: vi.fn((_combatantA: unknown, combatantB: { mob?: { hp?: number } }) => ({
    outcome: 'victory',
    combatantAHpRemaining: 97,
    combatantAMaxHp: 100,
    combatantBMaxHp: combatantB.mob?.hp ?? 12,
    combatantBHpRemaining: 0,
    combatantAStaminaRemaining: 91,
    combatantAManaRemaining: 42,
    log: [],
    potionsConsumed: [],
    damageByScalingStat: { melee: 10, ranged: 0, magic: 0 },
    resourceCostByScalingStat: { melee: 3, ranged: 0, magic: 0 },
  })),
  simulateTravelAmbushes: vi.fn(() => [{ turnOccurred: 1 }, { turnOccurred: 2 }]),
}));
vi.mock('../utils/pickWeighted.js', () => ({
  pickWeighted: vi.fn((items: unknown[]) => items[0]),
}));
vi.mock('./activityLogService', () => ({
  createActivityLog: vi.fn().mockResolvedValue({ id: 'log-1' }),
}));
vi.mock('./combatOrchestrationService', () => ({
  applyGuildCombatModifiers: vi.fn(),
  buildCombatLogResult: vi.fn(() => ({ log: true })),
  buildPlayerTemplateCombatant: vi.fn(() => ({ id: 'player-1' })),
  preparePlayerForCombat: vi.fn().mockResolvedValue({
    attackSkill: 'melee',
    attackLevel: 1,
    progression: { attributes: { evasion: 1 } },
    equipmentStats: {},
    perActionScaling: {},
    playerTemplate: [],
    potionPool: [],
    resources: {
      stamina: 100,
      maxStamina: 100,
      staminaRegenPerRound: 10,
      mana: 50,
      maxMana: 50,
      manaRegenPerRound: 5,
    },
    unlockedActions: [],
  }),
  processCombatVictoryRewards: vi.fn().mockResolvedValue({
    loot: [],
    overflow: [],
    newItemIds: [],
    updatedItemIds: [],
    xpGrants: [{ boostedXpAfterEfficiency: 6 }],
    questProgress: [],
  }),
}));
vi.mock('./durabilityService', () => ({
  degradeEquippedDurability: vi.fn().mockResolvedValue([]),
  resolveExplorationDurabilityMultiplier: vi.fn().mockReturnValue(1),
}));
vi.mock('./expeditionLockoutService', () => ({
  checkActivityLockout: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./gameNumbersService', () => ({
  getGameNumbers: vi.fn().mockResolvedValue({ 'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN': 0.03 }),
}));
vi.mock('./guildTaxService', () => ({
  spendWithTaxTx: vi.fn().mockResolvedValue({
    turnSpend: { currentTurns: 80, spent: 20 },
    taxResult: { taxAmount: 0, postTaxAmount: 20 },
  }),
  taxInfoFromResult: vi.fn(() => ({ taxAmount: 0, postTaxAmount: 20 })),
}));
vi.mock('./guildUpgradeService', () => ({
  getPlayerGuildModifiers: vi.fn().mockResolvedValue({
    combatDamage: 0,
    defenseBoost: 0,
    xpBoost: 0.15,
    travelCostReduction: 0,
    gatheringYield: 0,
    craftingCrit: 0,
    repairCostReduction: 0,
  }),
}));
vi.mock('./hpService', () => ({
  enterRecoveringState: vi.fn(),
  getHpState: vi.fn().mockResolvedValue({ currentHp: 100, maxHp: 100, isRecovering: false }),
  setHp: vi.fn(),
}));
vi.mock('./inventoryService', () => ({
  assertNotOverEncumbered: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./pendingLootService', () => ({
  storePendingLoot: vi.fn(),
}));
vi.mock('./playerActionService', () => ({
  inOneGo: vi.fn((_playerId: string, work: (expectFights: () => void) => Promise<unknown>) => work(() => undefined)),
}));
vi.mock('./potionService', () => ({
  deductConsumedPotions: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./progressService', () => ({
  trackProgress: vi.fn().mockResolvedValue([]),
}));
vi.mock('./resourceService', () => ({
  setAllResources: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./roadSceneService', () => ({ meetRoadScene: vi.fn() }));
vi.mock('./stateUpdateHelpers', () => ({
  buildStateUpdates: vi.fn().mockResolvedValue({}),
  mergeLootIntoStateUpdates: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./staticDataCacheService', () => ({
  getCachedMobTemplatesByZone: vi.fn().mockResolvedValue([
    {
      id: 'mob-1',
      name: 'Forest Rat',
      zoneId: 'zone-a',
      level: 1,
      hp: 12,
      accuracy: 8,
      defence: 4,
      magicDefence: 3,
      evasion: 2,
      damageMin: 2,
      damageMax: 4,
      damageType: 'physical',
      xpReward: 6,
      encounterWeight: 100,
      explorationTier: 1,
      dropChanceMultiplier: 1,
      spellPattern: [],
    },
  ]),
  getCachedZoneConnections: vi.fn(),
  getCachedZones: vi.fn(),
}));
vi.mock('./worldEventService', () => ({
  filterEventModifiers: vi.fn(() => []),
  getActiveEventsForZone: vi.fn().mockResolvedValue([]),
  getActiveWorldWideEvents: vi.fn().mockResolvedValue([]),
}));
vi.mock('./zoneDiscoveryService', () => ({
  discoverZonesFromTown: vi.fn().mockResolvedValue([]),
  ensureStarterDiscoveries: vi.fn(),
  getDiscoveredZoneIds: vi.fn(),
  respawnToHomeTown: vi.fn(),
}));
vi.mock('./zoneExplorationService', () => ({
  calculateExplorationPercent: vi.fn(),
  getExplorationPercent: vi.fn().mockResolvedValue({ percent: 100 }),
}));
vi.mock('./zoneService', () => ({
  invalidateZoneIdCache: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../utils/routeHelpers.js', () => ({
  buildPveCombatOptions: vi.fn(() => ({ combatMode: 'pve_open_world' })),
  calculateFleeWithGold: vi.fn(),
  serializeXpGrant: vi.fn((grant: unknown) => grant),
  toMobTemplate: vi.fn((raw: Record<string, unknown>) => ({
    ...raw,
    spellPattern: [],
    dropChanceMultiplier: raw.dropChanceMultiplier ?? 1,
  })),
  trackAchievements: vi.fn().mockResolvedValue(undefined),
}));

import { mockPrisma } from '../__test__/setup';
import {
  mobToTemplateCombatant,
  rollNormalExplorationMobRole,
  runTemplateCombat,
  simulateTravelAmbushes,
} from '@pocketrealm/game-engine';
import type { RoadSceneData } from '@pocketrealm/shared';
import { calculateFleeWithGold } from '../utils/routeHelpers.js';
import { createActivityLog } from './activityLogService';
import { processCombatVictoryRewards } from './combatOrchestrationService';
import { getGameNumbers } from './gameNumbersService';
import { spendWithTaxTx } from './guildTaxService';
import { setHp } from './hpService';
import { inOneGo } from './playerActionService';
import { meetRoadScene } from './roadSceneService';
import { buildStateUpdates } from './stateUpdateHelpers';
import { travelToZone } from './zoneRoutesService';

interface TravelResponseBody {
  events: Array<{
    description: string;
    details?: Record<string, unknown>;
  }>;
}

describe('travelToZone performance-sensitive ambush persistence', () => {
  const mockBuildStateUpdates = buildStateUpdates as ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.player.findUniqueOrThrow.mockResolvedValue({
      currentZoneId: 'zone-a',
      lastTravelledFromZoneId: null,
      homeTownId: 'town-1',
    });
    mockPrisma.playerZoneDiscovery.findUnique.mockResolvedValue({ playerId: 'p1', zoneId: 'zone-b' });
    mockPrisma.zoneConnection.findUnique.mockResolvedValue({ fromId: 'zone-a', toId: 'zone-b' });
    mockPrisma.zone.findUniqueOrThrow
      .mockResolvedValueOnce({
        id: 'zone-a',
        name: 'Forest Edge',
        zoneType: 'wild',
        travelCost: 20,
        explorationTiers: null,
      })
      .mockResolvedValueOnce({
        id: 'zone-b',
        name: 'Deep Forest',
        zoneType: 'wild',
        travelCost: 20,
        explorationTiers: null,
      });
    mockPrisma.mobFamilyMember.findMany.mockResolvedValue([
      { mobTemplateId: 'mob-1', mobFamilyId: 'family-rat' },
    ]);
    mockPrisma.turnBank.findUnique.mockResolvedValue({
      currentTurns: 80,
      lastRegenAt: new Date('2026-05-28T00:00:00.000Z'),
    });
    mockPrisma.player.update.mockResolvedValue({});
    mockPrisma.activityLog.createMany.mockResolvedValue({ count: 2 });
  });

  it('batches travel ambush combat logs and leaves victory HP persistence to final resources write', async () => {
    await travelToZone({
      body: { zoneId: '00000000-0000-0000-0000-000000000002' },
      player: { playerId: 'p1', username: 'Traveler' } as never,
    });

    expect(setHp).not.toHaveBeenCalled();
    expect(createActivityLog).not.toHaveBeenCalled();
    expect(mockPrisma.activityLog.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ playerId: 'p1', activityType: 'combat', turnsSpent: 0 }),
        expect.objectContaining({ playerId: 'p1', activityType: 'combat', turnsSpent: 0 }),
      ],
    });
    expect(processCombatVictoryRewards).toHaveBeenCalledWith(
      expect.objectContaining({ guildXpBoost: 0.15 }),
    );
    expect(mockBuildStateUpdates).toHaveBeenCalledWith('p1', [
      'hp',
      'resources',
      'skills',
      'characterProgression',
    ]);
  });

  it('expects fights on the way through a wild zone before it rolls or changes anything', async () => {
    vi.mocked(inOneGo).mockImplementationOnce((_playerId, work) => work(() => { throw new Error('Start again'); }));

    await expect(travelToZone({
      body: { zoneId: '00000000-0000-0000-0000-000000000002' },
      player: { playerId: 'p1', username: 'Traveler' } as never,
    })).rejects.toThrow('Start again');

    expect(simulateTravelAmbushes).not.toHaveBeenCalled();
    expect(spendWithTaxTx).not.toHaveBeenCalled();
    expect(mockPrisma.player.update).not.toHaveBeenCalled();
  });

  it('expects no fights on the way out of a town', async () => {
    const expectFights = vi.fn();
    vi.mocked(inOneGo).mockImplementationOnce((_playerId, work) => work(expectFights));
    mockPrisma.zone.findUniqueOrThrow.mockReset()
      .mockResolvedValueOnce({ id: 'zone-a', name: 'Millbrook', zoneType: 'town', travelCost: 0 })
      .mockResolvedValueOnce({ id: 'zone-b', name: 'Deep Forest', zoneType: 'wild', travelCost: 20 });

    await travelToZone({
      body: { zoneId: '00000000-0000-0000-0000-000000000002' },
      player: { playerId: 'p1', username: 'Traveler' } as never,
    });

    expect(expectFights).not.toHaveBeenCalled();
    expect(simulateTravelAmbushes).not.toHaveBeenCalled();
  });

  describe('a road scene on arrival', () => {
    const DESTINATION = '00000000-0000-0000-0000-000000000002';
    const travel = () => travelToZone({
      body: { zoneId: DESTINATION },
      player: { playerId: 'p1', username: 'Traveler' } as never,
    });

    it.each([
      ['wild', 'wild', 'destination'],
      ['town', 'wild', 'destination'],
      ['wild', 'town', 'departure'],
      ['town', 'town', null],
    ])('from %s to %s belongs to the wild zone on the way (%s)', async (from, to, expected) => {
      const roadScene = { key: 'kettle' } as RoadSceneData;
      vi.mocked(meetRoadScene).mockReset().mockResolvedValue(roadScene);
      mockPrisma.zone.findMany.mockResolvedValue([]);
      mockPrisma.zone.findUniqueOrThrow.mockReset()
        .mockResolvedValueOnce({ id: 'departure', name: 'A', zoneType: from, travelCost: 20 })
        .mockResolvedValueOnce({ id: 'destination', name: 'B', zoneType: to, travelCost: 20 });

      const { body } = await travel();

      if (expected) {
        expect(meetRoadScene).toHaveBeenCalledExactlyOnceWith(
          'p1',
          { place: 'travel', zone: expect.objectContaining({ id: expected }), turns: 20 },
          await vi.mocked(getGameNumbers).mock.results[0]!.value,
        );
        expect(body).toMatchObject({ roadScene });
      } else {
        expect(meetRoadScene).not.toHaveBeenCalled();
        expect(body).not.toHaveProperty('roadScene');
      }
    });

    it('never happens on the free way back or after a flight', async () => {
      vi.mocked(meetRoadScene).mockReset();
      vi.mocked(simulateTravelAmbushes).mockReturnValueOnce([{ turnOccurred: 20 }]);
      vi.mocked(runTemplateCombat).mockReturnValueOnce({ outcome: 'defeat', log: [], potionsConsumed: [] } as never);
      vi.mocked(calculateFleeWithGold).mockResolvedValueOnce({ outcome: 'clean_escape', remainingHp: 5 } as never);
      expect((await travel()).body).toMatchObject({ aborted: true });

      mockPrisma.player.findUniqueOrThrow.mockResolvedValue({ currentZoneId: 'zone-a', lastTravelledFromZoneId: DESTINATION });
      mockPrisma.zone.findUniqueOrThrow
        .mockResolvedValueOnce({ id: 'zone-a', name: 'A', zoneType: 'wild', travelCost: 20 })
        .mockResolvedValueOnce({ id: DESTINATION, name: 'B', zoneType: 'wild', travelCost: 20 });
      expect((await travel()).body).toMatchObject({ breadcrumbReturn: true });

      expect(meetRoadScene).not.toHaveBeenCalled();
    });
  });

  it('rolls every turn of the journey with the ambush chance that is set now', async () => {
    await travelToZone({
      body: { zoneId: '00000000-0000-0000-0000-000000000002' },
      player: { playerId: 'p1', username: 'Traveler' } as never,
    });

    expect(simulateTravelAmbushes).toHaveBeenCalledWith(20, 0.03);
  });

  it('applies elite role scaling and display names to travel ambushes', async () => {
    vi.mocked(simulateTravelAmbushes).mockReturnValueOnce([{ turnOccurred: 1 }]);
    vi.mocked(rollNormalExplorationMobRole).mockReturnValueOnce('elite');

    const result = await travelToZone({
      body: { zoneId: '00000000-0000-0000-0000-000000000002' },
      player: { playerId: 'p1', username: 'Traveler' } as never,
    });

    const eliteMob = expect.objectContaining({
      hp: 19,
      accuracy: 9,
      defence: 4,
      magicDefence: 3,
      damageMin: 2,
      damageMax: 5,
      xpReward: 8,
      mobDisplayName: 'Elite Forest Rat',
    });
    expect(rollNormalExplorationMobRole).toHaveBeenCalled();
    expect(mobToTemplateCombatant).toHaveBeenCalledWith(eliteMob);
    expect(processCombatVictoryRewards).toHaveBeenCalledWith(
      expect.objectContaining({ mob: eliteMob }),
    );
    const body = result.body as TravelResponseBody;
    expect(body.events).toHaveLength(1);
    expect(body.events[0]).toEqual(expect.objectContaining({
      description: expect.stringContaining('Elite Forest Rat'),
      details: expect.objectContaining({
        mobDisplayName: 'Elite Forest Rat',
        mobMaxHp: 19,
        mobRole: 'elite',
      }),
    }));
  });
});
