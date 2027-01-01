import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
    'CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION': 0.03,
  }),
}));

vi.mock('@/components/ui/Slider', () => ({ Slider: () => null }));

describe('Exploration', () => {
  afterEach(cleanup);

  it.each([
    ['None', 0, ['0.7', '0.21', '0.34', '10%']],
    ['Track', 0, ['0.5', '0.16', '0.34', '10%']],
    ['Prospect', 0, ['0.7', '0.07', '~1', '10%']],
    ['None', 10, ['0.7', '0.27', '0.44', '12%']],
  ])('expects results with the chances that the server uses now (focus: %s, Perception: %i)', (focus, perception, expected) => {
    render(
      <Exploration
        currentZone={{ name: 'Forest Edge', description: '', difficulty: 1 }}
        explorationProgress={null}
        trackableMobFamilies={[{ mobFamilyId: 'wolves', name: 'Wolves', minTier: 1 }]}
        prospectableResourceNodes={[{ resourceNodeId: 'node-1', resourceType: 'copper_ore', skillRequired: 'mining', levelRequired: 1 }]}
        perception={perception}
        availableTurns={1000}
        onStartExploration={vi.fn()}
        activityLog={[]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: focus }));

    const shown = ['Ambushes', 'Sites', 'Resources', 'Rare Find']
      .map((label) => screen.getByText(label).previousElementSibling?.textContent);

    // 100 turns
    expect(shown).toEqual(expected);
  });
});
