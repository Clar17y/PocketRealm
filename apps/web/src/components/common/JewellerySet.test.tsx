import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS, type GameNumbers } from '@pocketrealm/shared';

const { useGameNumbers } = vi.hoisted(() => ({ useGameNumbers: vi.fn<() => GameNumbers>() }));

vi.mock('@/hooks/useGameNumbers', () => ({ useGameNumbers }));

import { JewellerySet } from './JewellerySet';

const isGreen = (text: string) => screen.getByText(text).className.includes('--rpg-green-light');

describe('JewellerySet', () => {
  beforeEach(() => {
    useGameNumbers.mockReturnValue({
      ...ORIGINAL_GAME_NUMBERS,
      'JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS': 2,
      'JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS': 6,
    });
  });
  afterEach(cleanup);

  it('shows the bonuses and the pieces of a set', () => {
    render(<JewellerySet itemName="Coven Amulet" />);

    expect(screen.getByText('Might set')).toBeTruthy();
    expect(isGreen('2 pieces: +2 Power')).toBe(false);
    expect(isGreen('3 pieces: +6 Power')).toBe(false);
    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(isGreen('Coven Amulet')).toBe(false);
  });

  it.each([
    [["Warlord's Signet"], false, false],
    [["Warlord's Signet", 'Coven Amulet', 'Golem Band'], true, false],
    [["Warlord's Signet", 'Coven Amulet', 'Spectral Lantern'], false, true],
  ])('marks what the player has with %j', (wornNames, hasSmallBonus, hasBigBonus) => {
    render(<JewellerySet itemName="Coven Amulet" wornNames={wornNames} />);

    expect(isGreen('2 pieces: +2 Power')).toBe(hasSmallBonus);
    expect(isGreen('3 pieces: +6 Power')).toBe(hasBigBonus);
    expect(isGreen("Warlord's Signet")).toBe(true);
    expect(isGreen("Death Knight's Ring")).toBe(false);
  });

  it('shows nothing for other items, or for a server without the sets', () => {
    const { container, rerender } = render(<JewellerySet itemName="Ancient Ring" />);
    expect(container.innerHTML).toBe('');

    useGameNumbers.mockReturnValue(ORIGINAL_GAME_NUMBERS);
    rerender(<JewellerySet itemName="Coven Amulet" />);
    expect(container.innerHTML).toBe('');
  });
});
