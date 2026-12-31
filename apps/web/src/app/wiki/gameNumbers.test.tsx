import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import BossEncountersPage from './bosses/encounters/page';
import ExpeditionsPage from './bosses/expeditions/page';
import DamagePage from './combat/damage/page';
import GatheringPage from './crafting/gathering/page';
import EncounterSitesPage from './exploration/encounter-sites/page';
import ProbabilityPage from './exploration/probability/page';
import PvpCombatPage from './pvp/combat/page';
import EloPage from './pvp/elo/page';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({
    ...ORIGINAL_GAME_NUMBERS,
    'EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN': 0.006,
    'EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN': 0.0025,
    'EXPLORATION_CONSTANTS.RESOURCE_NODE_CHANCE': 0.0007,
    'EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE': 0.0003,
    'COMBAT_CONSTANTS.ENCOUNTER_TURN_COST': 70,
    'GATHERING_CONSTANTS.BASE_TURN_COST': 40,
    'WORLD_EVENT_CONSTANTS.BOSS_SIGNUP_TURN_COST': 220,
    'EXPEDITION_CONSTANTS.SIGNUP_TURN_COST': 350,
    'PVP_CONSTANTS.SCOUT_TURN_COST': 130,
    'PVP_CONSTANTS.CHALLENGE_TURN_COST': 510,
    'PVP_CONSTANTS.REVENGE_TURN_COST': 270,
    'PVP_CONSTANTS.K_FACTOR': 40,
  }),
}));

function rowOf(name: string): Array<string | null> {
  const row = screen.getAllByRole('row').find(({ firstElementChild }) => firstElementChild?.textContent === name);
  return Array.from(row?.children ?? [], (cell) => cell.textContent);
}

describe('wiki pages with numbers that can change without a deploy', () => {
  afterEach(cleanup);

  it.each([
    [ProbabilityPage, 'AMBUSH_CHANCE_PER_TURN', '0.6%'],
    [ProbabilityPage, 'ENCOUNTER_SITE_CHANCE_PER_TURN', '0.25%'],
    [ProbabilityPage, 'RESOURCE_NODE_CHANCE', '0.07%'],
    [ProbabilityPage, 'HIDDEN_CACHE_CHANCE', '0.03%'],
    [EncounterSitesPage, 'ENCOUNTER_SITE_CHANCE_PER_TURN', '0.25%'],
    [EncounterSitesPage, 'ENCOUNTER_TURN_COST', '70'],
    [DamagePage, 'ENCOUNTER_TURN_COST', '70'],
    [GatheringPage, 'BASE_TURN_COST', '40'],
    [BossEncountersPage, 'BOSS_SIGNUP_TURN_COST', '220'],
    [ExpeditionsPage, 'SIGNUP_TURN_COST', '350'],
    [PvpCombatPage, 'SCOUT_TURN_COST', '130'],
    [PvpCombatPage, 'CHALLENGE_TURN_COST', '510'],
    [PvpCombatPage, 'REVENGE_TURN_COST', '270'],
    [EloPage, 'K_FACTOR', '40'],
  ])('%o shows %s as the server uses it now', (Page, name, value) => {
    render(<Page />);

    expect(rowOf(name)[1]).toBe(value);
  });

  it('computes the discovery table and the example from the chances of now', () => {
    render(<ProbabilityPage />);

    expect(rowOf('1,000')).toEqual(['1,000', '99.8%', '91.8%', '50.4%', '25.9%', '9.5%']);
    expect(screen.getByText(/spending 1,000 turns/).textContent).toContain('an expected 6 ambushes and 2.5 encounter sites');
  });

  it('multiplies the cost of a fight by the mobs of a room', () => {
    render(<EncounterSitesPage />);

    expect(screen.getByText(/Each mob fought costs/).textContent).toContain('three mobs costs 210 turns total');
  });

  it('computes the rating examples from the K-factor of now', () => {
    render(<EloPage />);

    const deltas = screen.getAllByRole('row').map((row) => row.children[4]?.textContent).filter(Boolean);

    expect(deltas).toEqual(['Delta', '+20', '0', '-20', '+4', '-36', '+36', '-4', '+2', '-38']);
    expect(screen.getByText(/^Key insight/).textContent).toContain('grants +36 points (an upset)');
    expect(screen.getByText(/^Key insight/).textContent).toContain('only grants +4 points (expected win)');
  });
});
