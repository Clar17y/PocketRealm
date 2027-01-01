import { describe, expect, it } from 'vitest';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import type { BossActiveEffect, CombatPotion, ExpeditionMobState, RaidParticipant } from '@pocketrealm/shared';
import { resolveRaidRound } from './raidRoundResolver';
import { getNextTemplateAction, withMoveByHand } from './templateMove';
import { initThreatTable } from './threatSystem';

const stats: RaidParticipant['stats'] = {
  hp: 100, maxHp: 100, attack: 10, accuracy: 10, defence: 5, magicDefence: 5, dodge: 0, evasion: 0,
  damageMin: 5, damageMax: 10, speed: 1, damageType: 'physical',
};
const potion: CombatPotion = { name: 'Health Potion', healAmount: 50, templateId: 'hp-potion', potionType: 'hp' };

function makeParticipant(overrides: Partial<RaidParticipant> = {}): RaidParticipant {
  return {
    playerId: 'player',
    stats,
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
    templateRound: 1, activeEffects: [], healTargetPlayerId: null, availablePotions: [potion],
    ...overrides,
  };
}

/** Its second move is a strong one that it announces. */
const mole: ExpeditionMobState = {
  id: 'mole', mobTemplateId: 'mole', name: 'Mole', prefix: null, hp: 1000, maxHp: 1000, stats, activeEffects: [],
  actionTemplate: [
    { actionId: 'trash_attack', targetMode: 'single_target' },
    { actionId: 'trash_heavy_blow', targetMode: 'single_target', isTelegraphed: true },
  ],
};
const secondMole: ExpeditionMobState = { ...mole, id: 'second-mole' };

/** What a round really plays */
function playRound(participant: RaidParticipant, mobs = [mole], roundNumber = 1): string | undefined {
  const { participantResults } = resolveRaidRound({
    mobs: mobs.filter(({ hp }) => hp > 0),
    participants: [participant],
    threatTable: initThreatTable([participant.playerId]),
    roundNumber,
    numbers: ORIGINAL_GAME_NUMBERS,
  });
  return participantResults[0]?.actionId;
}

const effect = (stat: string, modifier = 0): BossActiveEffect => ({ name: stat, stat, modifier, roundsRemaining: 2 });
const cleanseFirst: RaidParticipant['template'] = [{
  actionId: 'light_attack',
  condition: { type: 'resource_above', resource: 'hp', threshold: 10 },
  thenActionId: 'use_cleanse_potion',
  sortOrder: 0,
}];
const cleansingPotion: CombatPotion = { ...potion, name: 'Cleanse Potion', healAmount: 0, potionType: 'cleanse' };

const withReactions: RaidParticipant['template'] = [
  { actionId: 'counter', condition: { type: 'physical_announced', threshold: 5 }, isReaction: true, sortOrder: 0 },
  { actionId: 'cleave', condition: { type: 'enemies_at_least', threshold: 2 }, isReaction: true, sortOrder: 1 },
  { actionId: 'normal_attack', sortOrder: 0 },
];

describe('getNextTemplateAction', () => {
  it('follows the steps of the template and starts again after the last one', () => {
    const next = [1, 2, 3, 4, 5].map((templateRound) => getNextTemplateAction(makeParticipant({ templateRound }), [mole], 1));
    expect(next.map(({ actionId }) => actionId)).toEqual(['normal_attack', 'counter', 'normal_attack', 'normal_attack', 'counter']);
  });

  it.each<[string, Partial<RaidParticipant>, string, string]>([
    ['a condition that is met', { templateRound: 3, hp: 40 }, 'use_hp_potion', 'use_hp_potion'],
    ['no potion left', { templateRound: 3, hp: 40, availablePotions: [] }, 'normal_attack', 'normal_attack'],
    ['potion sickness', { templateRound: 3, hp: 40, activeEffects: [effect('potionSickness')] }, 'normal_attack', 'normal_attack'],
    ['nothing to cleanse', { template: cleanseFirst, availablePotions: [cleansingPotion] }, 'light_attack', 'light_attack'],
    [
      'something to cleanse',
      { template: cleanseFirst, availablePotions: [cleansingPotion], activeEffects: [effect('accuracy', -5)] },
      'use_cleanse_potion', 'use_cleanse_potion',
    ],
    ['a player who is too tired', { templateRound: 2, stamina: 0 }, 'defend', 'counter'],
    ['a rooted player', { activeEffects: [effect('rooted')] }, 'defend', 'normal_attack'],
    ['a pinned player', { activeEffects: [effect('pinned')] }, 'defend', 'normal_attack'],
  ])('knows what the round plays with %s', (_, overrides, actionId, intendedActionId) => {
    const participant = makeParticipant(overrides);
    expect(getNextTemplateAction(participant, [mole], 1)).toEqual({ actionId, intendedActionId });
    expect(playRound(participant)).toBe(actionId);
  });

  it.each<[string, ExpeditionMobState[], number, string]>([
    ['an announced attack', [mole, secondMole], 2, 'counter'],
    ['an announced attack of a monster that has lost its move', [{ ...mole, activeEffects: [effect('staggered')] }], 2, 'normal_attack'],
    ['several monsters', [mole, secondMole], 1, 'cleave'],
    ['several monsters of which one still stands', [mole, { ...secondMole, hp: 0 }], 1, 'normal_attack'],
  ])('reacts to %s like the round', (_, mobs, roundNumber, actionId) => {
    const participant = makeParticipant({ template: withReactions });
    expect(getNextTemplateAction(participant, mobs, roundNumber)).toEqual({ actionId, intendedActionId: actionId });
    expect(playRound(participant, mobs, roundNumber)).toBe(actionId);
  });
});

describe('withMoveByHand', () => {
  it('plays the chosen move, whatever step the template is at', () => {
    for (const templateRound of [1, 2, 3, 7]) {
      const participant = makeParticipant({ templateRound, template: withReactions });
      expect(getNextTemplateAction(withMoveByHand(participant, 'ward'), [mole, secondMole], 2).actionId).toBe('ward');
      expect(participant.template).toBe(withReactions);
    }
  });
});
