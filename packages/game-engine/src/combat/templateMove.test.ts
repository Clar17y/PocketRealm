import { describe, expect, it } from 'vitest';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type { RaidParticipant } from '@pocketrealm/shared';
import { getNextTemplateAction, withMoveByHand } from './templateMove';

function makeParticipant(overrides: Partial<RaidParticipant> = {}): RaidParticipant {
  return {
    playerId: 'player',
    stats: {
      hp: 100, maxHp: 100, attack: 10, accuracy: 10, defence: 5, magicDefence: 5, dodge: 0, evasion: 0,
      damageMin: 5, damageMax: 10, speed: 1, damageType: 'physical',
    },
    template: [
      { actionId: 'normal_attack', sortOrder: 0 },
      { actionId: 'counter', sortOrder: 1 },
      {
        actionId: 'normal_attack',
        condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
        thenActionId: 'use_hp_potion',
        sortOrder: 2,
      },
    ],
    actionDefinitions: { ...BASE_ACTION_DEFINITIONS },
    hp: 100, maxHp: 100,
    stamina: 100, maxStamina: 100, staminaRegenPerRound: 0,
    mana: 50, maxMana: 50, manaRegenPerRound: 0,
    templateRound: 1, activeEffects: [], healTargetPlayerId: null, availablePotions: [],
    ...overrides,
  };
}

const nextAction = (overrides: Partial<RaidParticipant>) => getNextTemplateAction(makeParticipant(overrides)).actionId;

describe('getNextTemplateAction', () => {
  it('follows the steps of the template and starts again after the last one', () => {
    expect([1, 2, 3, 4, 5].map((templateRound) => nextAction({ templateRound })))
      .toEqual(['normal_attack', 'counter', 'normal_attack', 'normal_attack', 'counter']);
  });

  it('looks at the conditions', () => {
    expect(nextAction({ templateRound: 3, hp: 40 })).toBe('use_hp_potion');
  });

  it('names the move that the player is too tired for', () => {
    expect(getNextTemplateAction(makeParticipant({ templateRound: 2, stamina: 0 })))
      .toEqual({ actionId: 'defend', intendedActionId: 'counter' });
  });

  it('knows that a rooted player can only defend', () => {
    const activeEffects = [{ name: 'Rooted', stat: 'rooted', modifier: 0, roundsRemaining: 1 }];
    expect(getNextTemplateAction(makeParticipant({ activeEffects })))
      .toEqual({ actionId: 'defend', intendedActionId: 'normal_attack' });
  });
});

describe('withMoveByHand', () => {
  it('plays the chosen move, whatever step the template is at', () => {
    for (const templateRound of [1, 2, 3, 7]) {
      const participant = makeParticipant({ templateRound });
      expect(getNextTemplateAction(withMoveByHand(participant, 'ward')).actionId).toBe('ward');
      expect(participant.template).toHaveLength(3);
    }
  });
});
