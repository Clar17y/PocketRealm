import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import ProbabilityPage from './page';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({ ...ORIGINAL_GAME_NUMBERS, 'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN': 0.0325 }),
}));

describe('ProbabilityPage', () => {
  afterEach(cleanup);

  it('shows the travel ambush chance that the server uses now', () => {
    render(<ProbabilityPage />);

    expect(screen.getAllByText('3.25%')).toHaveLength(2);
  });

  it('formats tiny per-turn chances as meaningful percentages', () => {
    render(<ProbabilityPage />);

    expect(screen.getByText('0.15%')).toBeTruthy();
    expect(screen.getByText('0.05%')).toBeTruthy();
    expect(screen.getAllByText('0.01%').length).toBeGreaterThan(0);
    expect(screen.queryByText('0.0015')).toBeNull();
    expect(screen.queryByText('0.0001')).toBeNull();
  });
});
