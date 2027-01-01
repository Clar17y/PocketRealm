import type { ExpeditionMobState, NextTemplateAction, RaidParticipant } from '@pocketrealm/shared';
import { isRooted, resolveParticipantActions, type CombatParticipantState } from './combatHelpers';
import { announceMoves } from './raidMobPhase';

/** For a round in which the player picks the move. It takes the place of a step of the template, which goes on after it. */
export function withMoveByHand(participant: RaidParticipant, actionId: string): RaidParticipant {
  return { ...participant, template: [{ actionId, sortOrder: 0 }] };
}

/** What a player who is alone against these monsters does in a round that they leave to the template. */
export function getNextTemplateAction(
  participant: RaidParticipant,
  mobs: readonly ExpeditionMobState[],
  roundNumber: number,
): NextTemplateAction {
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
  resolveParticipantActions([participant], [state], [{
    enemies: mobs.filter(({ hp }) => hp > 0),
    announcements: announceMoves(mobs, roundNumber, participant),
    targetId: participant.targetMobId,
  }]);
  const { actionId, intendedActionId } = state;
  return { actionId: isRooted(participant) ? 'defend' : actionId, intendedActionId: intendedActionId ?? actionId };
}
