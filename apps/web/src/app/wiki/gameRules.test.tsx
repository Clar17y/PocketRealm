import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import BossEncountersPage from './bosses/encounters/page';
import CriticalHitsPage from './combat/critical-hits/page';
import HitChancePage from './combat/hit-chance/page';
import CraftingCritsPage from './crafting/crits/page';
import GatheringPage from './crafting/gathering/page';
import HealthPage from './resources/health/page';

vi.mock('@/hooks/useGameNumbers', () => ({ useGameNumbers: vi.fn() }));

const RULES_ON = {
  ...ORIGINAL_GAME_NUMBERS,
  'HP_CONSTANTS.HP_PER_VITALITY': 3,
  'HP_CONSTANTS.HP_PER_LEVEL': 1,
  'HP_CONSTANTS.REST_HEAL_SHARE': 0.024,
  'CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK': 0.015,
  'CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK': 1,
  'COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE': 0.5,
  'WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS': 1,
};

function pageText(Page: () => React.ReactNode, numbers: typeof ORIGINAL_GAME_NUMBERS): string {
  vi.mocked(useGameNumbers).mockReturnValue(numbers);
  render(<Page />);
  return screen.getByRole('heading', { level: 1 }).parentElement?.textContent?.replace(/\s+/g, ' ') ?? '';
}

describe('wiki text about rules that a number switches on', () => {
  afterEach(cleanup);

  it.each([
    [HealthPage, 'maxHP = 100 + characterLevel * 1 + vitalityLevel * 3 + equipmentHealthBonus', 'maxHP = 100 + vitalityLevel * 5 + equipmentHealthBonus'],
    [HealthPage, 'regenPerSecond = maxHP * 0.48%', 'regenPerSecond = 0.4 + vitalityLevel * 0.04'],
    [HealthPage, 'healed per turn scales with max HP.', 'healed per turn scales with Vitality.'],
    [HealthPage, 'healPerTurn = maxHP * 2.4%', 'healPerTurn = 2 + vitalityLevel * 0.2'],
    [CriticalHitsPage, '+ equipmentCritChance + luckAttribute × 1.5%, 0, 1)', '+ equipmentCritChance, 0, 1)'],
    [CriticalHitsPage, 'Each point of the Luck attribute adds 1.5%.', 'as a bonus stat.'],
    [CraftingCritsPage, 'luck is the Luck on your equipped gear plus 1 per point of your Luck attribute.', 'luck is the Luck on your equipped gear.'],
    [GatheringPage, 'luck is the Luck on your equipped gear plus 1 per point of your Luck attribute.', 'luck is the Luck on your equipped gear.'],
  ])('%o says what applies now', (Page, whenOn, whenOff) => {
    expect(pageText(Page, RULES_ON)).toContain(whenOn);
    cleanup();

    const textWhenOff = pageText(Page, ORIGINAL_GAME_NUMBERS);
    expect(textWhenOff).toContain(whenOff);
    expect(textWhenOff).not.toContain(whenOn);
  });

  it.each([
    [HitChancePage, 'it only glances off and deals 50% of its damage'],
    [BossEncountersPage, 'An attack that is sure to hit deals only 50% of its damage if you would have dodged it.'],
  ])('%o leaves out a rule that is switched off', (Page, rule) => {
    expect(pageText(Page, RULES_ON)).toContain(rule);
    cleanup();
    expect(pageText(Page, ORIGINAL_GAME_NUMBERS)).not.toContain(rule);
  });
});
