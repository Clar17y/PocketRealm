import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./inventoryService', () => ({
  getInventoryState: vi.fn().mockResolvedValue({ usedSlots: 5, capacity: 30, availableSlots: 25 }),
}));
vi.mock('./gameNumbersService', async () => {
  const { ORIGINAL_GAME_NUMBERS } = await vi.importActual<typeof import('@pocketrealm/shared')>('@pocketrealm/shared');
  return { getGameNumbers: vi.fn().mockResolvedValue(ORIGINAL_GAME_NUMBERS) };
});

import { mockPrisma } from '../__test__/setup';
import { EXPEDITION_SHOP_ITEMS } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { EXPEDITION_CONSTANTS, ORIGINAL_GAME_NUMBERS, getExpeditionSetBonusTexts } from '@pocketrealm/shared';
import { getExpeditionShop, purchaseShopItem } from './expeditionShopService';
import { getGameNumbers } from './gameNumbersService';
import { getInventoryState } from './inventoryService';

describe('getExpeditionShop', () => {
  const templates = EXPEDITION_SHOP_ITEMS.map((item, index) => ({
    id: `tmpl-${index}`,
    name: item.name,
    baseStats: { armor: index + 1 },
    maxDurability: 140,
  }));

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.player.findUnique.mockResolvedValue({ expeditionTokens: 42, seasonId: null });
    mockPrisma.itemTemplate.findMany.mockResolvedValue(templates);
  });

  it('returns the tokens and all 15 items with the stats of their templates', async () => {
    const shop = await getExpeditionShop('p1');

    expect(shop.tokens).toBe(42);
    expect(shop.items).toHaveLength(15);
    expect(shop.items).toEqual(EXPEDITION_SHOP_ITEMS.map((item, index) => ({
      ...item, ...getExpeditionSetBonusTexts(item.setId, ORIGINAL_GAME_NUMBERS), stats: { armor: index + 1 },
    })));
  });

  it('names the set bonus that counts now', async () => {
    vi.mocked(getGameNumbers).mockResolvedValueOnce({
      ...ORIGINAL_GAME_NUMBERS,
      'EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT': 20,
    });

    const shop = await getExpeditionShop('p1');

    expect(shop.items[0]).toMatchObject({ setId: 'vanguard', setBonus2pc: '+20% max HP' });
  });

  it("prefers the templates of the player's season", async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ expeditionTokens: 42, seasonId: 'season-1' });
    mockPrisma.itemTemplate.findMany.mockResolvedValue([...templates, { ...templates[0], id: 'seasonal', baseStats: { armor: 99 } }]);

    const shop = await getExpeditionShop('p1');

    expect(shop.items[0].stats).toEqual({ armor: 99 });
    expect(shop.items).toHaveLength(15);
    // The map keeps the last template of a name, so the permanent ones have to come first.
    expect(mockPrisma.itemTemplate.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ OR: [{ seasonId: null }, { seasonId: 'season-1' }] }),
      orderBy: [{ seasonId: { sort: 'desc', nulls: 'first' } }, { id: 'desc' }],
    }));
  });

  it('leaves out an item without a template', async () => {
    mockPrisma.itemTemplate.findMany.mockResolvedValue(templates.slice(1));

    const shop = await getExpeditionShop('p1');

    expect(shop.items.map((item) => item.id)).toEqual(EXPEDITION_SHOP_ITEMS.slice(1).map((item) => item.id));
  });

  it('throws NOT_FOUND when player does not exist', async () => {
    mockPrisma.player.findUnique.mockResolvedValue(null);

    await expect(getExpeditionShop('missing')).rejects.toThrow('Player not found');
  });
});

describe('purchaseShopItem', () => {
  const sampleItem = EXPEDITION_SHOP_ITEMS[0]; // vanguard_head, cost 80

  beforeEach(() => {
    vi.clearAllMocks();

    // Default mocks for a successful purchase
    mockPrisma.player.findUnique.mockResolvedValue({
      expeditionTokens: 200,
      currentZoneId: 'zone-1',
      seasonId: null,
    });
    mockPrisma.zone.findUnique.mockResolvedValue({ zoneType: 'town' });
    (getInventoryState as ReturnType<typeof vi.fn>).mockResolvedValue({
      usedSlots: 5, capacity: 30, availableSlots: 25,
    });
    mockPrisma.itemTemplate.findMany.mockResolvedValue([{
      id: 'tmpl-1',
      name: sampleItem.name,
      baseStats: { armor: 12, health: 30 },
      maxDurability: 100,
    }]);
    mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.player.findUniqueOrThrow.mockResolvedValue({ expeditionTokens: 120 });
    mockPrisma.item.create.mockResolvedValue({
      id: 'item-1',
      templateId: 'tmpl-1',
      ownerId: 'p1',
      rarity: 'epic',
      isSoulbound: true,
    });
  });

  it('succeeds: tokens deducted, item created soulbound', async () => {
    const result = await purchaseShopItem('p1', sampleItem.id);

    expect(result.item.name).toBe(sampleItem.name);
    expect(result.item.slot).toBe(sampleItem.slot);
    expect(result.item.isSoulbound).toBe(true);
    expect(result.item.rarity).toBe('epic');
    expect(result.tokensRemaining).toBe(120);

    // Token deduction via optimistic lock (race-condition safe)
    expect(mockPrisma.player.updateMany).toHaveBeenCalledWith({
      where: { id: 'p1', expeditionTokens: { gte: sampleItem.tokenCost } },
      data: { expeditionTokens: { decrement: sampleItem.tokenCost } },
    });

    // Item created with soulbound flag and doubled durability. The template has the stats, so they are not added a second time.
    expect(mockPrisma.item.create).toHaveBeenCalledWith({
      data: {
        ownerId: 'p1',
        templateId: 'tmpl-1',
        rarity: 'epic',
        quantity: 1,
        isSoulbound: true,
        maxDurability: 100 * EXPEDITION_CONSTANTS.SOULBOUND_DURABILITY_MULTIPLIER,
        currentDurability: 100 * EXPEDITION_CONSTANTS.SOULBOUND_DURABILITY_MULTIPLIER,
      },
    });
  });

  it("gives a player in a season the season's item", async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ expeditionTokens: 200, currentZoneId: 'zone-1', seasonId: 'season-1' });
    mockPrisma.itemTemplate.findMany.mockResolvedValue([
      { id: 'permanent', name: sampleItem.name, baseStats: {}, maxDurability: 100 },
      { id: 'seasonal', name: sampleItem.name, baseStats: {}, maxDurability: 100 },
    ]);

    await purchaseShopItem('p1', sampleItem.id);

    expect(mockPrisma.itemTemplate.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ OR: [{ seasonId: null }, { seasonId: 'season-1' }] }),
    }));
    expect(mockPrisma.item.create).toHaveBeenCalledWith({ data: expect.objectContaining({ templateId: 'seasonal' }) });
  });

  it('throws INVALID_ITEM for unknown item id', async () => {
    await expect(purchaseShopItem('p1', 'nonexistent')).rejects.toThrow('Invalid shop item');
  });

  it('throws INSUFFICIENT_TOKENS when balance is too low', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({
      expeditionTokens: 10, // less than the 80-token cost
      currentZoneId: 'zone-1',
    });

    await expect(purchaseShopItem('p1', sampleItem.id)).rejects.toThrow('Insufficient expedition tokens');
  });

  it('throws NOT_IN_TOWN when player is in a wild zone', async () => {
    mockPrisma.zone.findUnique.mockResolvedValue({ zoneType: 'wild' });

    await expect(purchaseShopItem('p1', sampleItem.id)).rejects.toThrow('Must be in a town');
  });

  it('throws NOT_IN_TOWN when player has no current zone', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({
      expeditionTokens: 200,
      currentZoneId: null,
    });

    await expect(purchaseShopItem('p1', sampleItem.id)).rejects.toThrow('Must be in a town');
  });

  it('throws INVENTORY_FULL when inventory is at capacity', async () => {
    (getInventoryState as ReturnType<typeof vi.fn>).mockResolvedValue({
      usedSlots: 30, capacity: 30, availableSlots: 0,
    });

    await expect(purchaseShopItem('p1', sampleItem.id)).rejects.toThrow('Inventory is full');
  });

  it('throws TEMPLATE_NOT_FOUND when ItemTemplate is missing', async () => {
    mockPrisma.itemTemplate.findMany.mockResolvedValue([]);

    await expect(purchaseShopItem('p1', sampleItem.id)).rejects.toThrow('Item template not found');
  });
});
