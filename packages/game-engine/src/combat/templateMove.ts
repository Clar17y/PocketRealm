import type { NextTemplateAction, RaidParticipant } from '@pocketrealm/shared';
import { isRooted, resolveParticipantActions, type CombatParticipantState } from './combatHelpers';
import { findPotionForMove } from './potionSelection';

/** For a round in which the player picks the move. It takes the place of a step of the template, which goes on after it. */
export function withMoveByHand(participant: RaidParticipant, actionId: string): RaidParticipant {
  return { ...participant, template: [{ actionId, sortOrder: 0 }] };
}

/** What the player does in the next round if they leave it to the template. */
export function getNextTemplateAction(participant: RaidParticipant): NextTemplateAction {
  const state: CombatParticipantState = {
    playerId: participant.playerId,
    hp: participant.hp,
    stamina: participant.stamina,
    mana: participant.mana,
    templateRound: participant.templateRound,
    healingDone: 0,
    actionId: 'defend',
    wasExhausted: false,
    actionDef: null,
  };
  resolveParticipantActions([participant], [state]);
  const { actionId, intendedActionId, actionDef, alternateActionDef } = state;
  if (isRooted(participant)) return { actionId: 'defend', intendedActionId: intendedActionId ?? actionId };

  // As in the round: if the potion of a step is no use now, the other move of its condition takes its place
  const potion = actionDef && findPotionForMove(actionDef, participant.availablePotions, participant.activeEffects);
  if (potion === -1 && alternateActionDef) {
    return { actionId: alternateActionDef.id, intendedActionId: alternateActionDef.id };
  }
  return { actionId, intendedActionId: intendedActionId ?? actionId };
}
