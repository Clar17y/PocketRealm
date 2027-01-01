import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAYER_ATTRIBUTES, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import type { InventoryItem } from './inventory.types';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({ ...ORIGINAL_GAME_NUMBERS, 'EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL': 0.75 }),
}));

import { InventoryItemModal } from './InventoryItemModal';

const plate: InventoryItem = {
  id: 'item-1',
  name: 'Mithril Plate',
  quantity: 1,
  rarity: 'common',
  description: 'Heavy.',
  type: 'armor',
  weightClass: 'heavy',
  slot: 'chest',
  requiredLevel: 30,
  salvageCost: null,
};

function renderModal(strength: number) {
  render(
    <InventoryItemModal
      item={plate}
      busy={false}
      isInTown={false}
      noFacility={false}
      wearer={{ characterLevel: 30, attributes: { ...DEFAULT_PLAYER_ATTRIBUTES, strength }, skills: [] }}
      wornNames={[]}
      onClose={vi.fn()}
      onBusyChange={vi.fn()}
      onTryAction={vi.fn()}
      onEquip={vi.fn()}
    />,
  );
  return screen.getByRole<HTMLButtonElement>('button', { name: 'Equip' });
}

describe('InventoryItemModal', () => {
  afterEach(cleanup);

  it('shows in red which points are missing, and does not let the player put the piece on', () => {
    const equip = renderModal(21);

    expect(screen.getByText('Requires 22 strength').className).toContain('--rpg-red');
    expect(screen.getByText('Requires character level 30').className).not.toContain('--rpg-red');
    expect(equip.disabled).toBe(true);
  });

  it('lets a player with enough points put the piece on', () => {
    const equip = renderModal(22);

    expect(screen.getByText('Requires 22 strength').className).not.toContain('--rpg-red');
    expect(equip.disabled).toBe(false);
  });
});
