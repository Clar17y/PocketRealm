import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAYER_ATTRIBUTES, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({
    ...ORIGINAL_GAME_NUMBERS,
    'EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL': 0.75,
    'CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK': 0.015,
  }),
}));

import { Equipment } from './Equipment';

const stats = {
  attack: 0, defence: 0, magicDefence: 0, hp: 0, dodge: 0, accuracy: 0, magicPower: 0, rangedPower: 0, luck: 0, critChance: 0, critDamage: 0,
};

function openChest(strength: number, equippedSlot: string | null = null) {
  render(
    <Equipment
      slots={[{ id: 'chest', name: 'Chest', item: null }]}
      inventoryItems={[{
        id: 'item-1',
        name: 'Mithril Plate',
        rarity: 'common',
        itemType: 'armor',
        slot: 'chest',
        weightClass: 'heavy',
        requiredLevel: 30,
        equippedSlot,
        durability: null,
      }]}
      wearer={{ characterLevel: 30, attributes: { ...DEFAULT_PLAYER_ATTRIBUTES, strength }, skills: [] }}
      onEquip={vi.fn()}
      stats={stats}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Chest' }));
}

describe('Equipment', () => {
  afterEach(cleanup);

  it('says what a player lacks for a piece, and does not let them put it on', () => {
    openChest(21);

    expect(screen.getByText('Requires 22 strength')).toBeTruthy();
    expect(screen.queryByText(/character level/)).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Equip' }).disabled).toBe(true);
  });

  it('lets a player with enough points put the piece on', () => {
    openChest(22);

    expect(screen.queryByText(/Requires/)).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Equip' }).disabled).toBe(false);
  });

  it('does not complain about a piece that the player already wears', () => {
    openChest(0, 'chest');

    expect(screen.queryByText(/Requires/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Equipped' })).toBeTruthy();
  });

  it.each([
    [10, '24%'],
    [70, '100%'],
  ])('adds the crit chance from %i Luck points to the one from gear, up to 100%%', (luck, expected) => {
    render(
      <Equipment
        slots={[]}
        inventoryItems={[]}
        wearer={{ characterLevel: 30, attributes: { ...DEFAULT_PLAYER_ATTRIBUTES, luck }, skills: [] }}
        stats={{ ...stats, luck: 7, critChance: 0.04 }}
      />,
    );

    expect(screen.getByText(expected)).toBeTruthy();
  });
});
