import { fetchApi, type TurnStateResponse } from './core';
import type {
  CompanionRaidData,
  CompanionRaidFight,
  CompanionRaidOrders,
  CompanionRaidOverview,
  StateUpdates,
} from '@pocketrealm/shared';

export interface StartCompanionRaidResponse {
  raid: CompanionRaidData;
  turns: TurnStateResponse;
  stateUpdates: StateUpdates;
}

export async function getCompanionRaids() {
  return fetchApi<CompanionRaidOverview>('/api/v1/raids');
}

export async function startCompanionRaid(themeId: string, companionIds: string[]) {
  return fetchApi<StartCompanionRaidResponse>('/api/v1/raids', {
    method: 'POST',
    body: JSON.stringify({ themeId, companionIds }),
  });
}

export async function fightCompanionRaid(orders: CompanionRaidOrders) {
  return fetchApi<CompanionRaidFight & { stateUpdates: StateUpdates }>('/api/v1/raids/fight', {
    method: 'POST',
    body: JSON.stringify(orders),
  });
}

export async function abandonCompanionRaid(id: string) {
  return fetchApi<{ success: boolean }>('/api/v1/raids/abandon', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
}
