import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@pocketrealm/database';
import { rollBonusStatsForRarity } from '@pocketrealm/game-engine';
import { HIDDEN_CACHE_CONSTANTS } from '@pocketrealm/shared';

let addStackableCallCount = 0;
vi.mock('./inventoryService', () => ({
  addStackableItemTx: vi.fn().mockImplementation(() => {
    addStackableCallCount++;
    return Promise.resolve({ itemId: `cache-item-${addStackableCallCount}`, quantity: 1, created: true });
  }),
}));

import { rollRarityWithLuck, grantCacheLootTx } from './cacheLootService';
import { addStackableItemTx } from './inventoryService';

beforeEach(() => {
  vi.clearAllMocks();
  addStackableCallCount = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// rollRarityWithLuck
// ---------------------------------------------------------------------------
describe('rollRarityWithLuck', () => {
  it('produces all 5 rarities at luck=0 over many rolls', () => {
    const counts: Record<string, number> = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
    for (let i = 0; i < 10000; i++) {
      counts[rollRarityWithLuck(0)]++;
    }
    expect(counts.common).toBeGreaterThan(0);
    expect(counts.uncommon).toBeGreaterThan(0);
    expect(counts.rare).toBeGreaterThan(0);
    expect(counts.epic).toBeGreaterThan(0);
    expect(counts.legendary).toBeGreaterThan(0);
  });

  it('shifts toward higher rarities at luck=100', () => {
    const lowLuckCounts: Record<string, number> = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
    const highLuckCounts: Record<string, number> = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };

    for (let i = 0; i < 5000; i++) {
      lowLuckCounts[rollRarityWithLuck(0)]++;
      highLuckCounts[rollRarityWithLuck(100)]++;
    }

    const lowEpicRate = lowLuckCounts.epic / 5000;
    const highEpicRate = highLuckCounts.epic / 5000;
    expect(highEpicRate).toBeGreaterThan(lowEpicRate);

    const lowCommonRate = lowLuckCounts.common / 5000;
    const highCommonRate = highLuckCounts.common / 5000;
    expect(highCommonRate).toBeLessThan(lowCommonRate);
  });

  it('clamps common weight at minimum 5 even at very high luck', () => {
    const counts: Record<string, number> = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
    for (let i = 0; i < 5000; i++) {
      counts[rollRarityWithLuck(1000)]++;
    }
    expect(counts.common).toBeGreaterThan(0);
    expect(counts.common).toBeLessThan(counts.uncommon + counts.rare + counts.epic);
  });
});

// ---------------------------------------------------------------------------
// grantCacheLootTx
// ---------------------------------------------------------------------------
describe('grantCacheLootTx', () => {
  const mockTx = {
    item: { create: vi.fn().mockResolvedValue({ id: 'soulbound-item-1' }) },
  } as unknown as Prisma.TransactionClient;
  const mockTxAny = mockTx as unknown as Record<string, any>;

  const params = {
    playerId: 'player-1',
    zoneId: 'zone-1',
    mobFamilyId: 'family-1',
    luck: 0,
  };

  beforeEach(() => {
    mockTxAny.resourceNode = { findMany: vi.fn() };
    mockTxAny.itemTemplate = { findMany: vi.fn() };
    mockTxAny.craftingRecipe = { findMany: vi.fn() };
    mockTxAny.player = {
      findUnique: vi.fn().mockResolvedValue({ account: { isPremium: false, premiumExpiresAt: null } }),
    };
    (mockTx.item.create as ReturnType<typeof vi.fn>).mockResolvedValue({});
  });

  // Helper: set up mocks for a zone with mining nodes that produce Cut Sapphire
  function setupMiningZone(txAny = mockTxAny) {
    txAny.craftingRecipe.findMany.mockReset();
    txAny.resourceNode.findMany.mockResolvedValue([
      { skillRequired: 'mining', levelRequired: 5 },
    ]);
    txAny.itemTemplate.findMany.mockResolvedValue([
      { id: 'raw-sapphire-id', name: 'Rough Sapphire' },
    ]);
    // craftingRecipe.findMany is called twice:
    // 1st: refining recipes (skillType: 'refining')
    // 2nd: soulbound recipes (soulbound: true, mobFamilyId: ...)
    txAny.craftingRecipe.findMany
      .mockResolvedValueOnce([{
        resultTemplateId: 'cut-sapphire-id',
        resultTemplate: { name: 'Cut Sapphire' },
        materials: [{ templateId: 'raw-sapphire-id', quantity: 2 }],
      }])
      .mockResolvedValueOnce([]); // no soulbound recipes
  }

  it('grants 2-4 cut gem drops when zone has resource nodes with refining recipes', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    setupMiningZone();

    const result = await grantCacheLootTx(mockTx, params);

    expect(result.materials.length).toBeGreaterThan(0);
    expect(result.materials[0]!.itemTemplateId).toBe('cut-sapphire-id');
    expect(result.materials[0]!.name).toBe('Cut Sapphire');
    expect(addStackableItemTx).toHaveBeenCalled();
    const totalQuantity = result.materials.reduce((sum, m) => sum + m.quantity, 0);
    expect(totalQuantity).toBeGreaterThanOrEqual(HIDDEN_CACHE_CONSTANTS.MATERIAL_ROLLS_MIN);
    expect(totalQuantity).toBeLessThanOrEqual(HIDDEN_CACHE_CONSTANTS.MATERIAL_ROLLS_MAX);
  });

  it('returns empty materials when zone has no resource nodes and no fallback recipes', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    mockTxAny.resourceNode.findMany.mockResolvedValue([]);
    mockTxAny.craftingRecipe.findMany.mockResolvedValue([]); // soulbound + fallback both empty

    const result = await grantCacheLootTx(mockTx, params);

    expect(result.materials).toEqual([]);
    expect(result.soulboundItem).toBeNull();
    expect(addStackableItemTx).not.toHaveBeenCalled();
  });

  it('grants fallback soulbound item when cache would otherwise be empty', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // > SOULBOUND_DROP_CHANCE → normal soulbound skipped
    mockTxAny.resourceNode.findMany.mockResolvedValue([]); // no gems → no materials
    // Only one craftingRecipe.findMany call: the fallback query
    // (normal soulbound path is skipped because Math.random > SOULBOUND_DROP_CHANCE)
    mockTxAny.craftingRecipe.findMany.mockResolvedValueOnce([{
      resultTemplateId: 'fallback-sword-1',
      resultTemplate: { name: 'Fallback Sword', itemType: 'weapon', stackable: false, maxDurability: 80 },
    }]);

    const result = await grantCacheLootTx(mockTx, params);

    expect(result.materials).toEqual([]);
    expect(result.soulboundItem).not.toBeNull();
    expect(result.soulboundItem!.itemTemplateId).toBe('fallback-sword-1');
    expect(result.soulboundItem!.name).toBe('Fallback Sword');
    expect(mockTx.item.create).toHaveBeenCalled();
  });

  describe('soulbound gear', () => {
    // A belt can roll inventory slots, gear without a slot can't. So the bonus shows that the slot counts.
    const belt = { itemType: 'armor', slot: 'belt', weightClass: 'heavy', requiredLevel: 12, baseStats: { armor: 4 } };

    beforeEach(() => {
      mockTxAny.item.findMany = vi.fn().mockResolvedValue([]);
      mockTxAny.resourceNode.findMany.mockResolvedValue([]); // no gems → no materials
      mockTxAny.craftingRecipe.findMany.mockResolvedValueOnce([{
        resultTemplateId: 'soul-belt-1',
        resultTemplate: { ...belt, name: 'Soul Belt', stackable: false, maxDurability: 80 },
      }]);
    });

    it('gets the bonus stats of its rarity, and the fallback reports it as a new item', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.999); // no regular drop, then legendary
      mockTxAny.item.create.mockResolvedValueOnce({ id: 'new-belt' });

      const result = await grantCacheLootTx(mockTx, { ...params, availableSlots: 1 });

      const bonusStats = rollBonusStatsForRarity(belt, 'legendary');
      expect(bonusStats).toHaveProperty('inventorySlots');
      expect(mockTxAny.item.create.mock.calls[0][0].data).toMatchObject({ rarity: 'legendary', bonusStats });
      expect(result).toMatchObject({ newItemIds: ['new-belt'], slotsConsumed: 1 });
      // The fallback asks for every mob family of the zone, not only for the one of the cache.
      expect(mockTxAny.craftingRecipe.findMany.mock.calls.map(([query]: [Prisma.CraftingRecipeFindManyArgs]) => query.where))
        .toEqual([{ soulbound: true, mobFamily: { zoneMappings: { some: { zoneId: 'zone-1' } } } }]);
    });

    it('keeps its bonus stats when the backpack is full', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.999).mockReturnValueOnce(0.01); // a regular drop, then legendary

      const result = await grantCacheLootTx(mockTx, { ...params, availableSlots: 0 });

      const bonusStats = rollBonusStatsForRarity(belt, 'legendary');
      expect(result.overflow).toEqual([expect.objectContaining({ rarity: 'legendary', bonusStats })]);
      expect(mockTx.item.create).not.toHaveBeenCalled();
    });

    it('has no bonus stats when it is common', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.01); // a regular drop, then common

      await grantCacheLootTx(mockTx, params);

      expect(mockTxAny.item.create.mock.calls[0][0].data).toMatchObject({ rarity: 'common', bonusStats: undefined });
    });
  });

  it('returns empty materials when no raw gem template exists', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    mockTxAny.resourceNode.findMany.mockResolvedValue([
      { skillRequired: 'mining', levelRequired: 5 },
    ]);
    mockTxAny.itemTemplate.findMany.mockResolvedValue([]); // no templates found
    mockTxAny.craftingRecipe.findMany
      .mockResolvedValueOnce([]) // refining recipes (empty since no gems)
      .mockResolvedValueOnce([]); // soulbound

    const result = await grantCacheLootTx(mockTx, params);

    expect(result.materials).toEqual([]);
    expect(addStackableItemTx).not.toHaveBeenCalled();
  });

  it('returns empty materials when no refining recipe exists for the raw gem', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    mockTxAny.resourceNode.findMany.mockResolvedValue([
      { skillRequired: 'mining', levelRequired: 5 },
    ]);
    mockTxAny.itemTemplate.findMany.mockResolvedValue([
      { id: 'raw-sapphire-id', name: 'Rough Sapphire' },
    ]);
    mockTxAny.craftingRecipe.findMany
      .mockResolvedValueOnce([]) // no refining recipes
      .mockResolvedValueOnce([]); // soulbound

    const result = await grantCacheLootTx(mockTx, params);

    expect(result.materials).toEqual([]);
    expect(addStackableItemTx).not.toHaveBeenCalled();
  });

  it('aggregates quantities when the same gem is picked multiple times', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    setupMiningZone();

    const result = await grantCacheLootTx(mockTx, params);

    // With only one gem type, all rolls should aggregate into one entry
    expect(result.materials.length).toBe(1);
    expect(result.materials[0]!.itemTemplateId).toBe('cut-sapphire-id');
    const totalQuantity = result.materials[0]!.quantity;
    expect(totalQuantity).toBeGreaterThanOrEqual(HIDDEN_CACHE_CONSTANTS.MATERIAL_ROLLS_MIN);
    expect(totalQuantity).toBeLessThanOrEqual(HIDDEN_CACHE_CONSTANTS.MATERIAL_ROLLS_MAX);
  });

  it('grants soulbound item when Math.random < SOULBOUND_DROP_CHANCE', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01);

    mockTxAny.resourceNode.findMany.mockResolvedValue([
      { skillRequired: 'mining', levelRequired: 5 },
    ]);
    mockTxAny.itemTemplate.findMany.mockResolvedValue([
      { id: 'raw-sapphire-id', name: 'Rough Sapphire' },
    ]);
    mockTxAny.craftingRecipe.findMany
      .mockResolvedValueOnce([{
        resultTemplateId: 'cut-sapphire-id',
        resultTemplate: { name: 'Cut Sapphire' },
        materials: [{ templateId: 'raw-sapphire-id', quantity: 2 }],
      }])
      .mockResolvedValueOnce([{
        resultTemplateId: 'sword-soul-1',
        resultTemplate: { name: 'Soulbound Sword', itemType: 'weapon', stackable: false, maxDurability: 100 },
      }]);

    const result = await grantCacheLootTx(mockTx, params);

    expect(result.soulboundItem).not.toBeNull();
    expect(result.soulboundItem!.itemTemplateId).toBe('sword-soul-1');
    expect(result.soulboundItem!.name).toBe('Soulbound Sword');
    expect(mockTx.item.create).toHaveBeenCalled();
  });

  it('does not grant soulbound item when Math.random >= SOULBOUND_DROP_CHANCE', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    setupMiningZone();

    const result = await grantCacheLootTx(mockTx, params);

    expect(result.soulboundItem).toBeNull();
  });

  it('does not grant soulbound item when no soulbound recipes exist', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.01);
    setupMiningZone();

    const result = await grantCacheLootTx(mockTx, params);

    // setupMiningZone returns [] for soulbound recipes
    expect(result.soulboundItem).toBeNull();
  });

  it('handles multiple resource nodes producing different cut gems', async () => {
    let callCount = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      callCount++;
      if (callCount > 10) return 0.99;
      return 0.5;
    });

    mockTxAny.resourceNode.findMany.mockResolvedValue([
      { skillRequired: 'mining', levelRequired: 5 },
      { skillRequired: 'foraging', levelRequired: 1 },
    ]);
    mockTxAny.itemTemplate.findMany.mockResolvedValue([
      { id: 'raw-sapphire-id', name: 'Rough Sapphire' },
      { id: 'raw-amber-id', name: 'Raw Amber' },
    ]);
    mockTxAny.craftingRecipe.findMany
      .mockResolvedValueOnce([
        {
          resultTemplateId: 'cut-sapphire-id',
          resultTemplate: { name: 'Cut Sapphire' },
          materials: [{ templateId: 'raw-sapphire-id', quantity: 2 }],
        },
        {
          resultTemplateId: 'polished-amber-id',
          resultTemplate: { name: 'Polished Amber' },
          materials: [{ templateId: 'raw-amber-id', quantity: 2 }],
        },
      ])
      .mockResolvedValueOnce([]); // soulbound

    const result = await grantCacheLootTx(mockTx, params);

    expect(result.materials.length).toBeGreaterThan(0);
    expect(addStackableItemTx).toHaveBeenCalled();
    const totalQuantity = result.materials.reduce((sum, m) => sum + m.quantity, 0);
    expect(totalQuantity).toBeGreaterThanOrEqual(HIDDEN_CACHE_CONSTANTS.MATERIAL_ROLLS_MIN);
    expect(totalQuantity).toBeLessThanOrEqual(HIDDEN_CACHE_CONSTANTS.MATERIAL_ROLLS_MAX);
  });

  it('uses Champion multiplier to increase material rolls', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    setupMiningZone();

    const base = await grantCacheLootTx(mockTx, params);
    const boostedTx = {
      item: { create: vi.fn().mockResolvedValue({}) },
    } as unknown as Prisma.TransactionClient;
    const boostedTxAny = boostedTx as unknown as Record<string, any>;
    boostedTxAny.resourceNode = { findMany: vi.fn() };
    boostedTxAny.itemTemplate = { findMany: vi.fn() };
    boostedTxAny.craftingRecipe = { findMany: vi.fn() };
    boostedTxAny.player = {
      findUnique: vi.fn().mockResolvedValue({
        account: {
          isPremium: true,
          premiumExpiresAt: new Date('2099-01-01T00:00:00.000Z'),
        },
      }),
    };
    setupMiningZone(boostedTxAny);
    const boosted = await grantCacheLootTx(boostedTx, params);

    const baseQuantity = base.materials.reduce((sum, drop) => sum + drop.quantity, 0);
    const boostedQuantity = boosted.materials.reduce((sum, drop) => sum + drop.quantity, 0);

    expect(boostedQuantity).toBeGreaterThan(baseQuantity);
  });
});
