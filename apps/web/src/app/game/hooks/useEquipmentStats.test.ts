import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { useEquipmentStats } from './useEquipmentStats';

const gameNumbers = {
  ...ORIGINAL_GAME_NUMBERS,
  'JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS': 2,
  'JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS': 8,
};

vi.mock('@/hooks/useGameNumbers', () => ({ useGameNumbers: () => gameNumbers }));

function worn(slot: string, name: string, luck: number, currentDurability: number | null = null) {
  return {
    slot,
    itemId: name,
    item: {
      id: name,
      rarity: 'common' as const,
      currentDurability,
      maxDurability: null,
      bonusStats: { luck: 1, armor: 2 },
      template: { id: name, name, itemType: 'armor', slot, tier: 4, baseStats: { luck }, maxDurability: 120 },
    },
  };
}

describe('useEquipmentStats', () => {
  it('adds up what the pieces and the jewellery set give', () => {
    const equipment = [
      worn('ring', 'Pixie Dust Ring', 6),
      worn('neck', 'Clover Pendant', 5),
      worn('charm', 'Goblin Trinket Charm', 4),
      { slot: 'chest', itemId: null, item: null },
    ];
    const { result } = renderHook(() => useEquipmentStats(equipment));

    expect(result.current).toMatchObject({ luck: 6 + 5 + 4 + 3 + 8, defence: 6, attack: 0 });
  });

  it('counts nothing for a broken piece', () => {
    const equipment = [
      worn('ring', 'Pixie Dust Ring', 6),
      worn('neck', 'Clover Pendant', 5, 0),
      worn('charm', 'Goblin Trinket Charm', 4),
    ];
    const { result } = renderHook(() => useEquipmentStats(equipment));

    expect(result.current).toMatchObject({ luck: 6 + 4 + 2 + 2, defence: 4 });
  });
});
