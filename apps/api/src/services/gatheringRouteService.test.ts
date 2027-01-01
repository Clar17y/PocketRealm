import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

vi.mock('./gameNumbersService', () => ({ getGameNumbers: vi.fn() }));
vi.mock('./expeditionLockoutService', () => ({ checkActivityLockout: vi.fn() }));
vi.mock('./turnBankService', () => ({
  spendPlayerTurnsTx: vi.fn(async (_tx: unknown, _playerId: string, spent: number) => ({ spent })),
}));
vi.mock('./inventoryService', () => ({
  addStackableItem: vi.fn(),
  addStackableItemTx: vi.fn().mockResolvedValue({ itemId: 'ore-stack', created: true }),
  assertNotOverEncumbered: vi.fn(),
  getInventoryState: vi.fn().mockResolvedValue({ availableSlots: 5 }),
}));
vi.mock('./combatStatsService', () => ({ getSkillLevel: vi.fn().mockResolvedValue(10) }));
vi.mock('./worldEventService', () => ({
  computeEventSummaries: vi.fn().mockReturnValue([]),
  computeZoneModifiers: vi.fn(),
  getActiveEventsForZone: vi.fn().mockResolvedValue([]),
  getActiveWorldWideEvents: vi.fn().mockResolvedValue([]),
}));
vi.mock('./guildTaxService', () => ({
  applyGuildTaxTx: vi.fn(),
  calculateEffectiveTurns: vi.fn((turns: number) => turns),
  calculateInflatedCost: vi.fn((turns: number) => turns),
  getPlayerTaxRateTx: vi.fn().mockResolvedValue({ taxRate: 0 }),
  taxInfoFromResult: vi.fn(),
}));
vi.mock('./guildUpgradeService', () => ({
  getPlayerGuildModifiers: vi.fn().mockResolvedValue({ gatheringYield: 0, xpBoost: 0 }),
}));
vi.mock('./buffService', () => ({ getBuffValue: vi.fn().mockResolvedValue(0) }));
vi.mock('./premiumEntitlement', () => ({ getHasActivePremiumEntitlement: vi.fn().mockResolvedValue(false) }));
vi.mock('./progressService', () => ({ trackProgress: vi.fn().mockResolvedValue([]) }));
vi.mock('./xpService', () => ({ grantSkillXp: vi.fn().mockResolvedValue({}) }));
vi.mock('./activityLogService', () => ({ createActivityLog: vi.fn().mockResolvedValue({ id: 'log-1' }) }));
vi.mock('./stateUpdateHelpers', () => ({
  fetchCharacterProgression: vi.fn(),
  fetchInventoryMeta: vi.fn().mockResolvedValue({ inventoryUsedSlots: 1 }),
  fetchItemDTOs: vi.fn().mockResolvedValue([]),
  fetchMaterialTotals: vi.fn(),
  fetchResourceState: vi.fn(),
  fetchSkillDTOs: vi.fn(),
}));
vi.mock('../utils/routeHelpers', () => ({
  assertNotRecovering: vi.fn(),
  paginationSchema: {},
  serializeXpGrant: vi.fn(),
  trackAchievements: vi.fn(),
}));

import { mockPrisma } from '../__test__/setup';
import { getGameNumbers } from './gameNumbersService';
import { mineResourceNode } from './gatheringRouteService';
import { addStackableItem, addStackableItemTx } from './inventoryService';
import { spendPlayerTurnsTx } from './turnBankService';
import { computeZoneModifiers } from './worldEventService';

const PLAYER = { playerId: 'p1', username: 'Miner' };
const NODE_ID = '11111111-1111-4111-8111-111111111111';

function mine(turns: number) {
  return mineResourceNode({ player: PLAYER, body: { playerNodeId: NODE_ID, turns } } as Parameters<typeof mineResourceNode>[0]);
}

describe('mineResourceNode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getGameNumbers).mockResolvedValue({ ...ORIGINAL_GAME_NUMBERS, 'GATHERING_CONSTANTS.BASE_TURN_COST': 40 });
    mockPrisma.playerResourceNode.findUnique.mockResolvedValue({
      id: NODE_ID,
      playerId: PLAYER.playerId,
      remainingCapacity: 100,
      decayedCapacity: 0,
      discoveredAt: new Date(),
      resourceNode: {
        id: 'node-1',
        zoneId: 'zone-1',
        zone: { name: 'Old Mine' },
        resourceType: 'copper_ore',
        skillRequired: 'mining',
        levelRequired: 10,
        baseYield: 2,
        maxCapacity: 100,
      },
    });
    mockPrisma.playerResourceNode.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.itemTemplate.findMany.mockResolvedValue([{ id: 'ore', name: 'Copper Ore' }]);
    mockPrisma.itemTemplate.findFirst.mockResolvedValue(null);
    mockPrisma.item.findFirst.mockResolvedValue(null);
    mockPrisma.player.findUnique.mockResolvedValue({ currentZoneId: 'zone-1' });
  });

  it('asks for the turns of one action at least', async () => {
    await expect(mine(39)).rejects.toMatchObject({ code: 'INVALID_TURNS', message: 'Minimum is 40 turns' });
    expect(spendPlayerTurnsTx).not.toHaveBeenCalled();
  });

  it.each([
    [1, 40, 5, 200],
    [1.5, 40, 5, 200],
    [0.7, 58, 4, 232],
  ])('takes the shared cost for each action with an event yield of %s', async (resourceYieldMultiplier, turnCostPerAction, actions, spent) => {
    vi.mocked(computeZoneModifiers).mockReturnValue({
      resourceYieldMultiplier,
    } as ReturnType<typeof computeZoneModifiers>);

    const { body } = await mine(239);

    expect(body).toMatchObject({ turns: { spent }, results: { actions }, yieldBreakdown: { turnCostPerAction } });
    expect(spendPlayerTurnsTx).toHaveBeenCalledWith(expect.anything(), PLAYER.playerId, spent);
  });

  it('puts a gem into the backpack as loot, which holds the player', async () => {
    vi.mocked(computeZoneModifiers).mockReturnValue({ resourceYieldMultiplier: 1 } as ReturnType<typeof computeZoneModifiers>);
    vi.mocked(addStackableItem).mockResolvedValue({ itemId: 'gem-stack', quantity: 1, created: true });
    mockPrisma.itemTemplate.findFirst.mockResolvedValue({ id: 'gem' });
    mockPrisma.playerEquipment.findMany.mockResolvedValue([]);
    const roll = vi.spyOn(Math, 'random').mockReturnValue(0);

    const { body } = await mine(40);
    roll.mockRestore();

    expect(body).toMatchObject({ gemCrit: { itemId: 'gem-stack', gemsFound: 1 } });
    expect(addStackableItem).toHaveBeenCalledExactlyOnceWith(PLAYER.playerId, 'gem', 1);
    expect(addStackableItemTx).toHaveBeenCalledExactlyOnceWith(expect.anything(), PLAYER.playerId, 'ore', expect.any(Number));
  });
});
