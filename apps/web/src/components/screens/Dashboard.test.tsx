import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAYER_ATTRIBUTES, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

const mocks = vi.hoisted(() => ({ useGameNumbers: vi.fn() }));

vi.mock('@/hooks/useGameNumbers', () => ({ useGameNumbers: mocks.useGameNumbers }));

import { Dashboard } from './Dashboard';

function renderDashboard(numbers: Partial<typeof ORIGINAL_GAME_NUMBERS> = {}) {
  mocks.useGameNumbers.mockReturnValue({ ...ORIGINAL_GAME_NUMBERS, ...numbers });
  render(
    <Dashboard
      playerData={{
        turns: 100, maxTurns: 1000, turnsRegenRate: 1, gold: 0, currentXP: 0, nextLevelXP: 100, currentLevelXp: 0, requiredLevelXp: 100,
        currentZone: 'Forest Edge', isRecovering: false, recoveryCost: null, isOverEncumbered: false,
      }}
      skills={[]}
      onNavigate={vi.fn()}
      characterProgression={{ characterLevel: 1, attributePoints: 5, attributes: DEFAULT_PLAYER_ATTRIBUTES }}
      activityLog={[]}
    />,
  );
}

describe('Dashboard attributes', () => {
  afterEach(cleanup);

  it('say what a point does with the original numbers', () => {
    renderDashboard();

    expect(screen.getByText('+5 max HP and faster healing')).toBeTruthy();
    expect(screen.getByText('Better forging and hidden caches')).toBeTruthy();
    for (const notInTheGameYet of ['Spirit', 'Speed', 'Perception']) {
      expect(screen.queryByText(notInTheGameYet)).toBeNull();
    }
  });

  it('say what a point does once the server has other numbers', () => {
    renderDashboard({
      'HP_CONSTANTS.HP_PER_VITALITY': 3,
      'CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK': 0.015,
      'CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK': 1,
      'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT': 5,
      'CHARACTER_CONSTANTS.REGEN_PER_SPIRIT': 0.3,
      'CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED': 0.0125,
      'CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION': 0.03,
    });

    expect(screen.getByText('+3 max HP and faster healing')).toBeTruthy();
    expect(screen.getByText('+1.5% crit chance, better crafting, gathering, forging and hidden caches')).toBeTruthy();
    expect(screen.getByText('+5 max stamina and mana, +0.3 of both each round')).toBeTruthy();
    expect(screen.getByText('+1.25% chance to hit twice, and you go first more often')).toBeTruthy();
    expect(screen.getByText('+3% sites, resources and hidden caches found, up to 60%')).toBeTruthy();
  });
});
