import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { ArenaScreen } from './ArenaScreen';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({
    ...ORIGINAL_GAME_NUMBERS,
    'PVP_CONSTANTS.SCOUT_TURN_COST': 130,
    'PVP_CONSTANTS.CHALLENGE_TURN_COST': 510,
  }),
}));

vi.mock('@/lib/api', () => ({
  getPvpRating: vi.fn().mockResolvedValue({}),
  getPvpLadder: vi.fn().mockResolvedValue({
    data: { opponents: [{ playerId: 'p2', username: 'Rival', rating: 1000, characterLevel: 12 }] },
  }),
}));

describe('ArenaScreen', () => {
  afterEach(cleanup);

  it.each([
    [129, true, true],
    [130, false, true],
    [509, false, true],
    [510, false, false],
  ])('compares %i turns with the costs that the server uses now', async (currentTurns, scoutDisabled, fightDisabled) => {
    render(<ArenaScreen characterLevel={12} busyAction={null} currentTurns={currentTurns} playerId="p1" />);

    expect((await screen.findByTitle('Scout (130 turns)')).hasAttribute('disabled')).toBe(scoutDisabled);
    expect(screen.getByTitle('Challenge (510 turns)').hasAttribute('disabled')).toBe(fightDisabled);
  });
});
