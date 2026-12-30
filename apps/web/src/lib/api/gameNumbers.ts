import { fetchApi } from './core';

export async function getGameNumbers() {
  return fetchApi<{ numbers: Record<string, number> }>('/api/v1/game-numbers', { auth: 'omit' });
}
