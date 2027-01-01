import type { RoadSceneData, RoadSceneResult } from '@pocketrealm/shared';
import { fetchApi } from './core';

export async function getWaitingRoadScene() {
  return fetchApi<{ scene: RoadSceneData | null }>('/api/v1/road-scenes/current');
}

export async function chooseInRoadScene(sceneKey: string, option: string) {
  return fetchApi<RoadSceneResult>('/api/v1/road-scenes/choose', {
    method: 'POST',
    body: JSON.stringify({ sceneKey, option }),
  });
}
