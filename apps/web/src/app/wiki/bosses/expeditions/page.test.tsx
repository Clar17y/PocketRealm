import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import ExpeditionsPage from './page';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({
    ...ORIGINAL_GAME_NUMBERS,
    'EXPEDITION_SET_CONSTANTS.VANGUARD_MAX_HP_PERCENT': 21,
    'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_CRIT_CHANCE_PERCENT': 22,
    'EXPEDITION_SET_CONSTANTS.SHARPSHOOTER_DOUBLE_HIT_PERCENT': 23,
    'EXPEDITION_SET_CONSTANTS.ARCANIST_MANA_REGEN_PERCENT': 24,
    'EXPEDITION_SET_CONSTANTS.ARCANIST_HEAL_SPLASH_PERCENT': 25,
  }),
}));

describe('ExpeditionsPage', () => {
  afterEach(cleanup);

  it('shows the set bonuses that the server uses now', () => {
    render(<ExpeditionsPage />);

    const rows = ['Vanguard', 'Sharpshooter', 'Arcanist'].map((set) => screen.getByText(set).closest('tr')?.textContent);

    expect(rows).toEqual([
      'Vanguard21% more maximum HPCounter also works like Taunt',
      'Sharpshooter22% added to the chance of a critical hit23% chance that a hit lands twice',
      'Arcanist24% more mana back each round25% of a heal also reaches the wounded member with the lowest HP',
    ]);
  });
});
