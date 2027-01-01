import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import BossEncountersPage from './bosses/encounters/page';
import CriticalHitsPage from './combat/critical-hits/page';
import DamagePage from './combat/damage/page';
import HitChancePage from './combat/hit-chance/page';
import CraftingCritsPage from './crafting/crits/page';
import GatheringPage from './crafting/gathering/page';
import ProbabilityPage from './exploration/probability/page';
import JewellerySetsPage from './items/jewellery-sets/page';
import HealthPage from './resources/health/page';
import ManaPage from './resources/mana/page';
import StaminaPage from './resources/stamina/page';

vi.mock('@/hooks/useGameNumbers', () => ({ useGameNumbers: vi.fn() }));

const RULES_ON = {
  ...ORIGINAL_GAME_NUMBERS,
  'HP_CONSTANTS.HP_PER_VITALITY': 3,
  'HP_CONSTANTS.HP_PER_LEVEL': 1,
  'HP_CONSTANTS.REST_HEAL_SHARE': 0.024,
  'CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK': 0.015,
  'CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK': 1,
  'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT': 5,
  'CHARACTER_CONSTANTS.REGEN_PER_SPIRIT': 0.3,
  'CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED': 0.0125,
  'CHARACTER_CONSTANTS.INITIATIVE_PER_SPEED': 0.5,
  'CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION': 0.03,
  'EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN': 0.0002,
  'EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN': 0.0005,
  'COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE': 0.5,
  'WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS': 1,
  'JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS': 2,
  'JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS': 6,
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
    [CriticalHitsPage, '+ equipmentCritChance + luck × 1.5%, 0, 1)', '+ equipmentCritChance, 0, 1)'],
    [CriticalHitsPage, 'Each point of Luck, from the attribute or from equipment, adds 1.5%.', 'as a bonus stat.'],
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
    [StaminaPage, 'maxStamina = 100 + avgLevel * 3 + spiritAttribute * 5'],
    [StaminaPage, 'regenPerRound = 10 + avgLevel * 0.2 + spiritAttribute * 0.3'],
    [StaminaPage, 'restHealPerTurn = 5 + avgLevel * 0.3 + spiritAttribute * 0.3'],
    [ManaPage, 'maxMana = 50 + magicLevel * 3 + spiritAttribute * 5'],
    [ManaPage, 'regenPerRound = 5 + magicLevel * 0.15 + spiritAttribute * 0.3'],
    [ManaPage, 'restHealPerTurn = 3 + magicLevel * 0.2 + spiritAttribute * 0.3'],
    [DamagePage, 'Each point of the Speed attribute adds 1.25% to the chance that your hit is followed by a second one'],
    [DamagePage, 'Each point of Speed also adds 0.5 to your initiative'],
    [ProbabilityPage, 'raises the chances of encounter sites, resource nodes and hidden caches by 3%, up to 60%.'],
    [ProbabilityPage, 'Each turn of an exploration has a 0.02% chance to bring one, each turn of a journey 0.05%.'],
    [ProbabilityPage, 'World EventRoad Scene100'],
    [JewellerySetsPage, "Might+2 Power+6 PowerWarlord's Signet, Death Knight's Ring, Wolf Fang Necklace"],
  ])('%o leaves out a rule that is switched off', (Page, rule) => {
    expect(pageText(Page, RULES_ON)).toContain(rule);
    cleanup();
    expect(pageText(Page, ORIGINAL_GAME_NUMBERS)).not.toContain(rule);
  });
});
