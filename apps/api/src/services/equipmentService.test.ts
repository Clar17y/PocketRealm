import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./cacheService', () => ({
  cachedQuery: vi.fn((_key: string, fetcher: () => Promise<unknown>) => fetcher()),
  invalidateCache: vi.fn(),
}));
vi.mock('./gameNumbersService', async () => {
  const { ORIGINAL_GAME_NUMBERS } = await vi.importActual<typeof import('@pocketrealm/shared')>('@pocketrealm/shared');
  return { getGameNumbers: vi.fn().mockResolvedValue(ORIGINAL_GAME_NUMBERS) };
});

import { ORIGINAL_GAME_NUMBERS, type EquipmentSlot } from '@pocketrealm/shared';
import { mockPrisma } from '../__test__/setup';
import { cachedQuery } from './cacheService';
import {
  isSkillType,
  getEquipmentStats,
  getProfessionLuck,
  getWornGear,
  getWornSetIds,
  equipItem,
  unequipSlot,
} from './equipmentService';
import { getGameNumbers } from './gameNumbersService';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('isSkillType', () => {
  it('returns true for valid skill types', () => {
    expect(isSkillType('melee')).toBe(true);
    expect(isSkillType('ranged')).toBe(true);
    expect(isSkillType('magic')).toBe(true);
    expect(isSkillType('mining')).toBe(true);
    expect(isSkillType('weaponsmithing')).toBe(true);
  });

  it('returns false for invalid strings', () => {
    expect(isSkillType('swimming')).toBe(false);
    expect(isSkillType('')).toBe(false);
    expect(isSkillType('MELEE')).toBe(false);
  });
});

describe('getProfessionLuck', () => {
  it.each([
    { perPoint: 0, luck: 4 },
    { perPoint: 1, luck: 14 },
  ])('is $luck with 4 Luck on gear and 10 points of it when a point counts $perPoint', async ({ perPoint, luck }) => {
    mockPrisma.playerEquipment.findMany.mockResolvedValue([
      { item: { currentDurability: 10, template: { baseStats: { luck: 4 }, maxDurability: 50 }, bonusStats: null } },
    ]);
    mockPrisma.player.findUnique.mockResolvedValue({
      characterXp: 0, characterLevel: 20, attributePoints: 0, attributes: { luck: 10 },
    });
    const numbers = { ...ORIGINAL_GAME_NUMBERS, 'CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK': perPoint };

    expect(await getProfessionLuck('p1', numbers)).toBe(luck);
  });
});

describe('getEquipmentStats', () => {
  it('returns zeroes when nothing equipped', async () => {
    mockPrisma.playerEquipment.findMany.mockResolvedValue([]);

    const stats = await getEquipmentStats('p1');
    expect(stats.attack).toBe(0);
    expect(stats.armor).toBe(0);
    expect(stats.health).toBe(0);
  });

  it('sums base + bonus stats from equipped items', async () => {
    mockPrisma.playerEquipment.findMany.mockResolvedValue([
      {
        item: {
          currentDurability: 10,
          template: { baseStats: { attack: 5, accuracy: 2 }, maxDurability: 50 },
          bonusStats: { attack: 1 },
        },
      },
      {
        item: {
          currentDurability: 20,
          template: { baseStats: { armor: 10 }, maxDurability: 50 },
          bonusStats: null,
        },
      },
    ]);

    const stats = await getEquipmentStats('p1');
    expect(stats.attack).toBe(6); // 5 + 1
    expect(stats.accuracy).toBe(2);
    expect(stats.armor).toBe(10);
  });

  it('broken gear contributes zero stats', async () => {
    mockPrisma.playerEquipment.findMany.mockResolvedValue([
      {
        item: {
          currentDurability: 0,
          template: { baseStats: { attack: 100 }, maxDurability: 50 },
          bonusStats: null,
        },
      },
    ]);

    const stats = await getEquipmentStats('p1');
    expect(stats.attack).toBe(0);
  });

  it('uses template maxDurability when item durability is null', async () => {
    mockPrisma.playerEquipment.findMany.mockResolvedValue([
      {
        item: {
          currentDurability: null,
          template: { baseStats: { attack: 5 }, maxDurability: 50 },
          bonusStats: null,
        },
      },
    ]);

    const stats = await getEquipmentStats('p1');
    // null ?? 50 = 50, 50 > 0, so stats count
    expect(stats.attack).toBe(5);
  });

  it('ignores unsupported stat keys while still summing supported combat stats', async () => {
    mockPrisma.playerEquipment.findMany.mockResolvedValue([
      {
        item: {
          currentDurability: 25,
          template: {
            baseStats: {
              evasion: 10,
              defence: 7,
              healthRegen: 2,
              dodge: 3,
              magicDefence: 1,
            },
            maxDurability: 50,
          },
          bonusStats: {
            defence: 4,
            health: 5,
          },
        },
      },
    ]);

    const stats = await getEquipmentStats('p1');
    expect(stats.dodge).toBe(3);
    expect(stats.magicDefence).toBe(1);
    expect(stats.health).toBe(5);
    expect(stats.attack).toBe(0);
    expect(stats.armor).toBe(0);
  });

  describe('with jewellery of one set', () => {
    const wear = (...pieces: Array<[name: string, currentDurability: number]>) => {
      mockPrisma.playerEquipment.findMany.mockResolvedValue(pieces.map(([name, currentDurability]) => ({
        item: { currentDurability, template: { name, baseStats: { health: 10 }, maxDurability: 50 }, bonusStats: null },
      })));
    };

    beforeEach(() => {
      vi.mocked(getGameNumbers).mockResolvedValue({
        ...ORIGINAL_GAME_NUMBERS,
        'JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS': 6,
        'JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS': 20,
      });
    });
    afterEach(() => {
      vi.mocked(getGameNumbers).mockResolvedValue(ORIGINAL_GAME_NUMBERS);
    });

    it('adds the bonus of the set', async () => {
      wear(['Golem Band', 50], ['Primordial Shard Necklace', 50], ['Crystal Core Charm', 1]);

      expect(await getEquipmentStats('p1')).toMatchObject({ health: 50, attack: 0, dodge: 0, luck: 0 });
    });

    it('does not count a broken piece', async () => {
      wear(['Golem Band', 50], ['Primordial Shard Necklace', 50], ['Crystal Core Charm', 0]);

      expect((await getEquipmentStats('p1')).health).toBe(26);
    });

    it('adds the current bonus to stats from the cache, and nothing to those without names', async () => {
      wear(['Golem Band', 50], ['Primordial Shard Necklace', 50]);
      await getEquipmentStats('p1');
      const cached = await vi.mocked(cachedQuery).mock.results[0].value;
      expect(cached).toMatchObject({ health: 20, pieces: ['Golem Band', 'Primordial Shard Necklace'] });

      vi.mocked(cachedQuery).mockResolvedValueOnce(cached);
      expect(await getEquipmentStats('p1')).toMatchObject({ health: 26 });

      const { pieces: _, ...withoutNames } = cached;
      vi.mocked(cachedQuery).mockResolvedValueOnce(withoutNames);
      expect(await getEquipmentStats('p1')).toEqual(withoutNames);
    });
  });
});

describe('getWornGear', () => {
  it('names the worn item of each slot', async () => {
    mockPrisma.playerEquipment.findMany.mockResolvedValue([
      { slot: 'head', item: { template: { name: 'Iron Helmet' } } },
      { slot: 'main_hand', item: { template: { name: 'Oak Staff' } } },
    ]);

    expect(await getWornGear('p1')).toEqual({ head: 'Iron Helmet', main_hand: 'Oak Staff' });
    expect(mockPrisma.playerEquipment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { playerId: 'p1', itemId: { not: null } } }),
    );
  });
});

describe('getWornSetIds', () => {
  it('names the set of each worn piece that is not broken', async () => {
    const makePiece = (setId: string | null, currentDurability: number | null) => (
      { item: { currentDurability, template: { setId, maxDurability: 140 } } }
    );
    mockPrisma.playerEquipment.findMany.mockResolvedValue([
      makePiece('vanguard', 140), makePiece('vanguard', null), makePiece('arcanist', 0), makePiece(null, 1), { item: null },
    ]);

    expect(await getWornSetIds('p1')).toEqual(['vanguard', 'vanguard', null]);
    expect(mockPrisma.playerEquipment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { playerId: 'p1', itemId: { not: null } } }),
    );
  });
});

describe('equipItem', () => {
  beforeEach(() => {
    // ensureEquipmentSlots calls
    mockPrisma.playerEquipment.findMany.mockResolvedValue([]);
    mockPrisma.playerEquipment.createMany.mockResolvedValue({ count: 11 });
    mockPrisma.playerEquipment.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.playerEquipment.upsert.mockResolvedValue({});
  });

  it('throws 404 when item not found', async () => {
    mockPrisma.item.findUnique.mockResolvedValue(null);

    await expect(equipItem('p1', 'missing', 'main_hand')).rejects.toThrow('Item not found');
  });

  it('throws when item not owned by player', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'other-player',
      template: { itemType: 'weapon', slot: 'main_hand' },
    });

    await expect(equipItem('p1', 'item-1', 'main_hand')).rejects.toThrow('Item not found');
  });

  it('throws for non-equipment item type', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: { itemType: 'material', slot: null },
    });

    await expect(equipItem('p1', 'item-1', 'main_hand')).rejects.toThrow(
      'Only weapons/armor can be equipped'
    );
  });

  it('throws for wrong slot', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: { itemType: 'weapon', slot: 'main_hand', requiredSkill: 'melee', requiredLevel: 1 },
    });

    await expect(equipItem('p1', 'item-1', 'head')).rejects.toThrow('Item must be equipped in slot');
  });

  it('throws for stacked items', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 5,
      template: { itemType: 'weapon', slot: 'main_hand', requiredSkill: 'melee', requiredLevel: 1 },
    });

    await expect(equipItem('p1', 'item-1', 'main_hand')).rejects.toThrow('Cannot equip stacked items');
  });

  it('throws for insufficient character level (armor)', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: { itemType: 'armor', slot: 'chest', requiredLevel: 10 },
    });
    mockPrisma.player.findUnique.mockResolvedValue({ characterLevel: 5 });

    await expect(equipItem('p1', 'item-1', 'chest')).rejects.toThrow(
      'Insufficient character level'
    );
  });

  it('successfully equips armor when level is sufficient', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: { itemType: 'armor', slot: 'chest', requiredLevel: 5 },
    });
    mockPrisma.player.findUnique.mockResolvedValue({ characterLevel: 10 });
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ attributes: {} }]);

    await equipItem('p1', 'item-1', 'chest');
    expect(mockPrisma.$queryRaw).toHaveBeenCalledExactlyOnceWith(expect.arrayContaining([expect.stringContaining('FOR NO KEY UPDATE')]), 'p1');
    expect(mockPrisma.$queryRaw).toHaveBeenCalledBefore(mockPrisma.playerEquipment.updateMany);
    expect(mockPrisma.playerEquipment.upsert).toHaveBeenCalled();
  });

  it('refuses a piece that was sold while the request waited for the player', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: { itemType: 'armor', slot: 'chest', requiredLevel: 5 },
    });
    mockPrisma.player.findUnique.mockResolvedValue({ characterLevel: 10 });
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ attributes: {} }]);
    mockPrisma.item.count.mockImplementationOnce(async () => (mockPrisma.$queryRaw.mock.calls.length > 0 ? 0 : 1));

    await expect(equipItem('p1', 'item-1', 'chest')).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
    expect(mockPrisma.item.count).toHaveBeenCalledExactlyOnceWith({ where: { id: 'item-1', ownerId: 'p1' } });
    expect(mockPrisma.playerEquipment.upsert).not.toHaveBeenCalled();
  });

  it('throws for insufficient skill level (weapon)', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: { itemType: 'weapon', slot: 'main_hand', requiredSkill: 'melee', requiredLevel: 20 },
    });
    mockPrisma.playerSkill.findUnique.mockResolvedValue({ level: 5 });

    await expect(equipItem('p1', 'item-1', 'main_hand')).rejects.toThrow(
      'Insufficient skill level'
    );
  });

  describe('with gear that asks for attributes', () => {
    const robe = { itemType: 'armor', slot: 'chest', weightClass: 'light', requiredLevel: 30 };
    const plate = { ...robe, weightClass: 'heavy' };
    const staff = { itemType: 'weapon', slot: 'main_hand', requiredSkill: 'magic', requiredLevel: 30 };

    function mockHero(template: { slot: string }, attributes: Record<string, number>) {
      mockPrisma.item.findUnique.mockResolvedValue({ id: 'item-1', ownerId: 'p1', quantity: 1, template });
      mockPrisma.player.findUnique.mockResolvedValue({ characterLevel: 30 });
      mockPrisma.playerSkill.findUnique.mockResolvedValue({ level: 30 });
      const tx = { ...mockPrisma, $queryRaw: vi.fn().mockResolvedValue([{ attributes }]) };
      mockPrisma.$transaction.mockImplementationOnce((work: (client: unknown) => unknown) => work(tx));
      return tx;
    }

    beforeEach(() => {
      vi.mocked(getGameNumbers).mockResolvedValue({
        ...ORIGINAL_GAME_NUMBERS,
        'EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL': 0.75,
        'EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL': 0.5,
      });
    });

    afterEach(() => {
      vi.mocked(getGameNumbers).mockResolvedValue(ORIGINAL_GAME_NUMBERS);
    });

    it.each([
      ['plate', plate, { strength: 21, intelligence: 40 }, 'Insufficient strength to equip item (requires 22)'],
      ['a staff', staff, { strength: 40, intelligence: 14 }, 'Insufficient intelligence to equip item (requires 15)'],
      ['a robe', robe, {}, 'Insufficient intelligence to equip item (requires 22)'],
    ])('refuses %s with one point too few', async (_name, template, attributes, message) => {
      mockHero(template, attributes);

      await expect(equipItem('p1', 'item-1', template.slot as EquipmentSlot)).rejects.toMatchObject({
        statusCode: 400,
        code: 'INSUFFICIENT_ATTRIBUTE',
        message,
      });
      expect(mockPrisma.playerEquipment.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.playerEquipment.upsert).not.toHaveBeenCalled();
    });

    it.each([
      ['plate', plate, { strength: 22 }],
      ['a staff', staff, { intelligence: 15 }],
    ])('allows %s with exactly enough points', async (_name, template, attributes) => {
      const tx = mockHero(template, attributes);

      await equipItem('p1', 'item-1', template.slot as EquipmentSlot);
      expect(mockPrisma.playerEquipment.upsert).toHaveBeenCalled();
      expect(tx.$queryRaw).toHaveBeenCalledExactlyOnceWith(expect.arrayContaining([expect.stringContaining('FOR NO KEY UPDATE')]), 'p1');
    });

    it('checks the level first', async () => {
      mockHero({ ...plate, requiredLevel: 31 } as typeof plate, {});

      await expect(equipItem('p1', 'item-1', 'chest')).rejects.toMatchObject({ code: 'INSUFFICIENT_LEVEL' });
    });

    it('asks for nothing with the original numbers', async () => {
      vi.mocked(getGameNumbers).mockResolvedValue(ORIGINAL_GAME_NUMBERS);
      mockHero(plate, {});

      await equipItem('p1', 'item-1', 'chest');
      expect(mockPrisma.playerEquipment.upsert).toHaveBeenCalled();
    });
  });
});

describe('unequipSlot', () => {
  it('sets slot itemId to null', async () => {
    mockPrisma.playerEquipment.findMany.mockResolvedValue([]);
    mockPrisma.playerEquipment.createMany.mockResolvedValue({ count: 11 });
    mockPrisma.playerEquipment.update.mockResolvedValue({});

    await unequipSlot('p1', 'main_hand');
    expect(mockPrisma.playerEquipment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { itemId: null } })
    );
  });
});
