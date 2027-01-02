import { describe, expect, it } from 'vitest';
import type { CraftOrderResponse } from './api';
import { describeOrder, formatChance, getOrderLimits } from './craftOrders';

describe('the limits of an order', () => {
  it('go from an even chance to everything that the player can pay for', () => {
    const limits = getOrderLimits(100, 1, 1000);

    expect(limits.map(({ crafts }) => crafts)).toEqual([70, 139, 231, 1000]);
    expect(limits.map(({ chance }) => formatChance(chance))).toEqual(['50%', '75%', '90%', '>99%']);
  });

  it('leave out what the player cannot pay for', () => {
    expect(getOrderLimits(100, 1, 100).map(({ crafts }) => crafts)).toEqual([70, 100]);
    expect(getOrderLimits(5000, 1, 40).map(({ crafts, chance }) => [crafts, formatChance(chance)])).toEqual([[40, '<1%']]);
    expect(getOrderLimits(100, 1, 0)).toEqual([]);
  });

  it('are higher for several pieces', () => {
    const [even] = getOrderLimits(100, 3, 1000);

    expect(even?.crafts).toBeGreaterThan(250);
    expect(even?.crafts).toBeLessThan(300);
  });
});

it('tells the activity log what an order did', () => {
  const result = {
    order: {
      rarity: 'epic', pieces: 2, finished: 1, end: 'limit',
      crafted: { common: 90, uncommon: 4 }, forged: { common: 45, uncommon: 15, rare: 2 }, worked: { common: 27, uncommon: 5, rare: 1 },
    },
    crafted: { quantity: 94 },
    craftedItemDetails: [
      { id: '1', isCrit: true, rarity: 'epic', bonusStats: { rangedPower: 12, critChance: 0.03 } },
      { id: '2', isCrit: true, rarity: 'rare', bonusStats: { luck: 2 } },
      { id: '3', isCrit: false, rarity: 'common' },
    ],
  } as Partial<CraftOrderResponse> as CraftOrderResponse;

  expect(describeOrder(result, 'Oak Bow')).toEqual([
    'Order of epic Oak Bow: 1 of 2 done after 94 crafts and 62 forgings.',
    'New epic Oak Bow: +12 Ranged Power, +3% Crit Chance.',
    'Left over: 1 rare, 1 common.',
  ]);
});
