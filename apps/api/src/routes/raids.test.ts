import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/auth', () => ({
  authenticate: vi.fn((_req: unknown, _res: unknown, next: () => void) => next()),
}));
vi.mock('../services/companionRaidService', () => ({
  abandonCompanionRaid: vi.fn(),
  fightCompanionRaid: vi.fn(),
  getCompanionRaids: vi.fn(),
  startCompanionRaid: vi.fn(),
}));

import { requireActiveSeason } from '../middleware/seasonGuard';
import {
  abandonCompanionRaid,
  fightCompanionRaid,
  getCompanionRaids,
  startCompanionRaid,
} from '../services/companionRaidService';
import { raidsRouter } from './raids';

type Handler = (req: unknown, res: unknown, next: (err?: unknown) => void) => Promise<void>;
interface Layer { route?: { path: string; methods: Record<string, boolean>; stack: { handle: Handler }[] } }

const routes = (raidsRouter as unknown as { stack: Layer[] }).stack.flatMap(({ route }) => route ?? []);

function findHandlers(method: string, path: string): Handler[] {
  return routes.find((route) => route.path === path && route.methods[method])!.stack.map(({ handle }) => handle);
}

/** Calls the route and returns its answer, or the error that it passes on. */
async function call(method: string, path: string, body: unknown = {}) {
  const answer = { status: 200, body: undefined as unknown, error: undefined as unknown };
  const res = {
    status: (code: number) => { answer.status = code; return res; },
    json: (data: unknown) => { answer.body = data; return res; },
  };
  await findHandlers(method, path).at(-1)!({ player: { playerId: 'p1' }, body }, res, (error) => { answer.error = error; });
  return answer;
}

describe('raid routes', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the raids of the player', async () => {
    vi.mocked(getCompanionRaids).mockResolvedValue({ companions: [], themes: [], raid: null });

    expect(await call('get', '/')).toMatchObject({ status: 200, body: { companions: [], themes: [], raid: null } });
    expect(getCompanionRaids).toHaveBeenCalledWith('p1');
  });

  it('starts a raid', async () => {
    vi.mocked(startCompanionRaid).mockResolvedValue({ raid: { id: 'raid-1' } } as never);

    const answer = await call('post', '/', { themeId: 'wolf_pack', companionIds: ['torvin', 'ysolde'] });

    expect(answer).toMatchObject({ status: 201, body: { raid: { id: 'raid-1' } } });
    expect(startCompanionRaid).toHaveBeenCalledWith('p1', 'wolf_pack', ['torvin', 'ysolde']);
  });

  it.each([
    ['the same companion twice', { themeId: 'wolf_pack', companionIds: ['torvin', 'torvin'] }],
    ['five companions', { themeId: 'wolf_pack', companionIds: ['a', 'b', 'c', 'd', 'e'] }],
    ['no list', { themeId: 'wolf_pack' }],
    ['no raid', { companionIds: [] }],
  ])('refuses to start with %s', async (_name, body) => {
    expect((await call('post', '/', body)).error).toMatchObject({ name: 'ZodError' });
    expect(startCompanionRaid).not.toHaveBeenCalled();
  });

  it('passes the orders on', async () => {
    const orders = {
      mode: 'round', id: 'raid-1', attempt: 1, currentRoom: 0, roundNumber: 3, targetMobId: 'mob-0-1', healTargetId: 'torvin',
    };
    vi.mocked(fightCompanionRaid).mockResolvedValue({ outcome: 'undecided' } as never);

    expect(await call('post', '/fight', orders)).toMatchObject({ status: 200, body: { outcome: 'undecided' } });
    expect(fightCompanionRaid).toHaveBeenCalledWith('p1', orders);
  });

  it.each([
    ['an unknown way to fight', { mode: 'raid', id: 'raid-1', attempt: 1, currentRoom: 0, roundNumber: 0 }],
    ['an order for no round', { mode: 'round', id: 'raid-1' }],
    ['an order for no raid', { mode: 'round', attempt: 1, currentRoom: 0, roundNumber: 0 }],
  ])('refuses %s', async (_name, body) => {
    expect((await call('post', '/fight', body)).error).toMatchObject({ name: 'ZodError' });
    expect(fightCompanionRaid).not.toHaveBeenCalled();
  });

  it('gives up the raid that the player names', async () => {
    expect(await call('post', '/abandon', { id: 'raid-1' })).toMatchObject({ status: 200, body: { success: true } });
    expect(abandonCompanionRaid).toHaveBeenCalledWith('p1', 'raid-1');

    expect((await call('post', '/abandon')).error).toMatchObject({ name: 'ZodError' });
    expect(abandonCompanionRaid).toHaveBeenCalledOnce();
  });

  it('changes nothing for a player whose season has ended', () => {
    const changing = routes.filter(({ methods }) => methods.post);

    expect(changing).toHaveLength(3);
    for (const { path } of changing) expect(findHandlers('post', path)).toContain(requireActiveSeason);
  });
});
