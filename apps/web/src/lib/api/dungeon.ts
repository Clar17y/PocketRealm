import type {
  DungeonBonusId,
  DungeonFightResult,
  DungeonOverview,
  DungeonPayout,
  DungeonRunView,
  QuestProgressUpdate,
  StateUpdates,
} from '@pocketrealm/shared';
import type { SkillXpGrantResponse } from './combat';
import { fetchApi, type TurnStateResponse } from './core';

const DUNGEON_PATH = '/api/v1/dungeon';

/** What a request has changed for the player outside the dungeon */
export interface DungeonSideEffects {
  turns?: TurnStateResponse;
  questProgress?: QuestProgressUpdate[];
  stateUpdates?: StateUpdates;
}

export interface DungeonRunResponse extends DungeonSideEffects {
  run: DungeonRunView;
}

export interface DungeonFightResponse extends DungeonFightResult, DungeonSideEffects {
  skillXpGrants: SkillXpGrantResponse[];
}

export interface DungeonLeaveResponse extends DungeonSideEffects {
  payout: DungeonPayout;
}

function post<T>(action: string, body?: object) {
  return fetchApi<T>(`${DUNGEON_PATH}/${action}`, { method: 'POST', body: body && JSON.stringify(body) });
}

export async function getDungeon() {
  return fetchApi<DungeonOverview>(DUNGEON_PATH);
}

export async function enterDungeon() {
  return post<DungeonRunResponse>('enter');
}

export async function startDungeonFight() {
  return post<DungeonRunResponse>('start');
}

/** Without a move the template plays. A move or a target of the player's own makes it a fight by hand. */
export async function playDungeonRound(move: { action?: string; targetMobSlot?: number }) {
  return post<DungeonFightResponse>('round', move);
}

export async function finishDungeonFight() {
  return post<DungeonFightResponse>('fight');
}

export async function takeDungeonBonus(bonusId: DungeonBonusId) {
  return post<DungeonRunResponse>('bonus', { bonusId });
}

export async function leaveDungeon() {
  return post<DungeonLeaveResponse>('leave');
}
