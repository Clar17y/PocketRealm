import type { NextTemplateAction, RaidParticipant } from '@pocketrealm/shared';
import { isRooted, resolveParticipantActions, type CombatParticipantState } from './combatHelpers';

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
  return {
    actionId: isRooted(participant) ? 'defend' : state.actionId,
    intendedActionId: state.intendedActionId ?? state.actionId,
  };
}
