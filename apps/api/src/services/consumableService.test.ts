import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./hpService', () => ({
  getHpState: vi.fn(),
}));

import { mockPrisma } from '../__test__/setup';
import { getHpState } from './hpService';
import { useConsumable } from './consumableService';
const mockGetHpState = vi.mocked(getHpState);
const now = new Date('2025-06-01T12:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useConsumable', () => {
  it('throws 404 when item not found', async () => {
    mockPrisma.item.findUnique.mockResolvedValue(null);

    await expect(useConsumable('p1', 'missing', now)).rejects.toThrow('Item not found');
  });

  it('throws when item not owned by player', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'other-player',
      template: { itemType: 'consumable', name: 'Potion' },
    });

    await expect(useConsumable('p1', 'item-1', now)).rejects.toThrow('Item not found');
  });

  it('throws when item is not consumable', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      template: { itemType: 'weapon', name: 'Sword' },
    });

    await expect(useConsumable('p1', 'item-1', now)).rejects.toThrow('Item is not a consumable');
  });

  it('throws when consumable has no effect', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      template: { itemType: 'consumable', name: 'Empty Potion', consumableEffect: null },
    });

    await expect(useConsumable('p1', 'item-1', now)).rejects.toThrow('no usable effect');
  });

  it('throws when recovering', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: {
        itemType: 'consumable',
        name: 'Health Potion',
        consumableEffect: { type: 'heal_flat', value: 50 },
      },
    });
    mockGetHpState.mockResolvedValue({
      currentHp: 0,
      maxHp: 100,
      regenPerSecond: 0.4,
      lastHpRegenAt: now.toISOString(),
      isRecovering: true,
      recoveryCost: 100,
    });

    await expect(useConsumable('p1', 'item-1', now)).rejects.toThrow(
      'Cannot use potions while knocked out'
    );
  });

  it('throws when already at full HP', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: {
        itemType: 'consumable',
        name: 'Health Potion',
        consumableEffect: { type: 'heal_flat', value: 50 },
      },
    });
    mockGetHpState.mockResolvedValue({
      currentHp: 100,
      maxHp: 100,
      regenPerSecond: 0.4,
      lastHpRegenAt: now.toISOString(),
      isRecovering: false,
      recoveryCost: null,
    });

    await expect(useConsumable('p1', 'item-1', now)).rejects.toThrow('Already at full HP');
  });

  it('heals with flat healing and decrements quantity', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 3,
      template: {
        itemType: 'consumable',
        name: 'Health Potion',
        consumableEffect: { type: 'heal_flat', value: 50 },
      },
    });
    mockGetHpState.mockResolvedValue({
      currentHp: 50,
      maxHp: 100,
      regenPerSecond: 0.4,
      lastHpRegenAt: now.toISOString(),
      isRecovering: false,
      recoveryCost: null,
    });
    mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.item.update.mockResolvedValue({ quantity: 2 });

    const result = await useConsumable('p1', 'item-1', now);
    expect(result.healedAmount).toBe(50);
    expect(result.currentHp).toBe(100);
    expect(result.remainingQuantity).toBe(2);
    expect(mockPrisma.item.update).toHaveBeenCalledWith({
      where: { id: 'item-1' },
      data: { quantity: { decrement: 1 } },
    });
  });

  it('keeps the potion when the HP has changed since it was read', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 2,
      template: {
        itemType: 'consumable',
        name: 'Health Potion',
        consumableEffect: { type: 'heal_flat', value: 50 },
      },
    });
    const lastHpRegenAt = new Date('2025-06-01T11:59:00Z');
    mockGetHpState.mockResolvedValue({
      currentHp: 10,
      maxHp: 100,
      regenPerSecond: 0.4,
      lastHpRegenAt: lastHpRegenAt.toISOString(),
      isRecovering: false,
      recoveryCost: null,
    });
    mockPrisma.player.updateMany.mockResolvedValue({ count: 0 });

    await expect(useConsumable('p1', 'item-1', now)).rejects.toMatchObject({
      statusCode: 409,
      code: 'HP_STATE_CHANGED',
    });
    expect(mockPrisma.player.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'p1', lastHpRegenAt, isRecovering: false },
      data: { currentHp: 60, lastHpRegenAt: now },
    });
    expect(mockPrisma.item.update).not.toHaveBeenCalled();
  });

  describe('when a raid round drinks from the same stack at this moment', () => {
    /** Once this request holds the player, only this is left of the two potions. */
    const leave = (left: { quantity: number } | null) => {
      const stack = {
        id: 'item-1',
        ownerId: 'p1',
        quantity: 2,
        template: {
          itemType: 'consumable',
          name: 'Health Potion',
          consumableEffect: { type: 'heal_flat', value: 50 },
        },
      };
      mockPrisma.item.findUnique.mockImplementation(async () => (
        mockPrisma.$queryRaw.mock.calls.length > 0 ? left : stack
      ));
      mockGetHpState.mockResolvedValue({
        currentHp: 50,
        maxHp: 100,
        regenPerSecond: 0.4,
        lastHpRegenAt: now.toISOString(),
        isRecovering: false,
        recoveryCost: null,
      });
      mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
    };

    it('removes the stack with its last potion', async () => {
      leave({ quantity: 1 });

      const result = await useConsumable('p1', 'item-1', now);

      expect(result.remainingQuantity).toBeNull();
      expect(mockPrisma.item.delete).toHaveBeenCalledWith({ where: { id: 'item-1' } });
      expect(mockPrisma.item.update).not.toHaveBeenCalled();
    });

    it('heals nobody without a potion', async () => {
      leave(null);

      await expect(useConsumable('p1', 'item-1', now)).rejects.toThrow('Item not found');
      expect(mockPrisma.player.updateMany).not.toHaveBeenCalled();
    });
  });

  it('rejects cleanse potions outside combat', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      template: { itemType: 'consumable', consumableEffect: { type: 'cleanse_magic_dot', value: 0 } },
    });

    await expect(useConsumable('p1', 'item-1', now)).rejects.toMatchObject({
      statusCode: 400,
      code: 'COMBAT_ONLY',
    });
  });

  it('rejects buff potions outside combat', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      template: { itemType: 'consumable', consumableEffect: { type: 'buff_attack', value: 0.25, duration: 5 } },
    });

    await expect(useConsumable('p1', 'item-1', now)).rejects.toMatchObject({
      statusCode: 400,
      code: 'COMBAT_ONLY',
    });
  });

  it('heals with percentage healing', async () => {
    mockPrisma.item.findUnique.mockResolvedValue({
      id: 'item-1',
      ownerId: 'p1',
      quantity: 1,
      template: {
        itemType: 'consumable',
        name: 'Recovery Potion',
        consumableEffect: { type: 'heal_percent', value: 0.5 },
      },
    });
    mockGetHpState.mockResolvedValue({
      currentHp: 10,
      maxHp: 100,
      regenPerSecond: 0.4,
      lastHpRegenAt: now.toISOString(),
      isRecovering: false,
      recoveryCost: null,
    });
    mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.item.delete.mockResolvedValue({});

    const result = await useConsumable('p1', 'item-1', now);
    expect(result.currentHp).toBe(60); // 10 + floor(100 * 0.5) = 60
    expect(result.remainingQuantity).toBeNull(); // deleted
  });
});
