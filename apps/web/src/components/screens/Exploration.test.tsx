import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { Exploration } from './Exploration';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({
    ...ORIGINAL_GAME_NUMBERS,
    'EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN': 0.007,
    'EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN': 0.0021,
    'EXPLORATION_CONSTANTS.RESOURCE_NODE_CHANCE': 0.0034,
    'EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE': 0.001,
  }),
}));

vi.mock('@/components/ui/Slider', () => ({ Slider: () => null }));

describe('Exploration', () => {
  afterEach(cleanup);

  it('expects results with the chances that the server uses now', () => {
    render(
      <Exploration
        currentZone={{ name: 'Forest Edge', description: '', minLevel: 1 }}
        explorationProgress={null}
        availableTurns={1000}
        onStartExploration={vi.fn()}
        activityLog={[]}
      />,
    );

    const expected = ['Ambushes', 'Sites', 'Resources', 'Rare Find']
      .map((label) => screen.getByText(label).previousElementSibling?.textContent);

    // 100 turns
    expect(expected).toEqual(['0.7', '0.21', '0.34', '10%']);
  });
});
