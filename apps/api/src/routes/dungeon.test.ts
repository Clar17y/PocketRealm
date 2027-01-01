import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const player = { accountId: 'account-1', playerId: 'player-1', username: 'Rook', seasonId: 'season-1', role: 'player' };
let seasonStatus = 'active';

vi.mock('../middleware/auth', () => ({
  authenticate: vi.fn((req: any, _res: unknown, next: () => void) => {
    req.player = player;
    req.season = { id: 'season-1', status: seasonStatus };
    next();
  }),
}));

vi.mock('../services/dungeon/visit', () => ({
  getDungeonOverview: vi.fn().mockResolvedValue({ week: '2027-01-04' }),
  enterDungeon: vi.fn().mockResolvedValue({ state: 'ready' }),
  chooseDungeonBonus: vi.fn().mockResolvedValue({ state: 'ready', bonuses: ['mending'] }),
  leaveDungeon: vi.fn().mockResolvedValue({
    payout: { loot: [], pendingLootSessionId: null },
    items: { newItemIds: ['new'], updatedItemIds: ['stack'] },
  }),
}));

vi.mock('../services/dungeon/fight', () => ({
  startDungeonFight: vi.fn(),
  playDungeonRound: vi.fn(),
  finishDungeonFight: vi.fn(),
}));

vi.mock('../services/stateUpdateHelpers', () => ({
  buildStateUpdates: vi.fn().mockResolvedValue({ hp: {} }),
  mergeLootIntoStateUpdates: vi.fn().mockResolvedValue(undefined),
}));

import { errorHandler } from '../middleware/errorHandler';
import { playDungeonRound, type DungeonFightReport } from '../services/dungeon/fight';
import { chooseDungeonBonus, enterDungeon, getDungeonOverview } from '../services/dungeon/visit';
import { buildStateUpdates, mergeLootIntoStateUpdates } from '../services/stateUpdateHelpers';
import { dungeonRouter } from './dungeon';

const app = express().use(express.json()).use('/dungeon', dungeonRouter).use(errorHandler);

const ongoing: DungeonFightReport = {
  outcome: 'ongoing', floor: 3, initialMobs: [], rounds: [], byHand: true, found: [], payout: null, run: null,
  turns: null, xpGrants: [], questProgress: [], items: { newItemIds: [], updatedItemIds: [], removedItemIds: [] },
};

describe('the routes of the endless dungeon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seasonStatus = 'active';
  });

  it('lets a character whose season has ended look, but not play', async () => {
    seasonStatus = 'ended';

    expect((await request(app).get('/dungeon')).body).toEqual({ week: '2027-01-04' });
    expect((await request(app).post('/dungeon/enter')).body.error.code).toBe('SEASON_ENDED');
    expect(getDungeonOverview).toHaveBeenCalledWith('player-1', 'season-1');
    expect(enterDungeon).not.toHaveBeenCalled();
  });

  it('only takes bonuses that exist', async () => {
    expect((await request(app).post('/dungeon/bonus').send({ bonusId: 'toString' })).status).toBe(400);
    expect((await request(app).post('/dungeon/bonus')).status).toBe(400);
    expect(chooseDungeonBonus).not.toHaveBeenCalled();

    const { body } = await request(app).post('/dungeon/bonus').send({ bonusId: 'mending' });
    expect(body).toEqual({ run: { state: 'ready', bonuses: ['mending'] } });
  });

  it('plays a round with and without a move', async () => {
    vi.mocked(playDungeonRound).mockResolvedValue(ongoing);

    await request(app).post('/dungeon/round');
    await request(app).post('/dungeon/round').send({ action: 'defend', targetMobSlot: 2 });

    const who = { playerId: 'player-1', username: 'Rook', seasonId: 'season-1' };
    expect(playDungeonRound).toHaveBeenNthCalledWith(1, who, {});
    expect(playDungeonRound).toHaveBeenNthCalledWith(2, who, { action: 'defend', targetMobSlot: 2 });
    expect((await request(app).post('/dungeon/round').send({ targetMobSlot: -1 })).status).toBe(400);
  });

  it('says what a round has changed outside the dungeon', async () => {
    vi.mocked(playDungeonRound).mockResolvedValue({
      ...ongoing, items: { newItemIds: [], updatedItemIds: ['potions'], removedItemIds: ['last potion'] },
    });

    const { body } = await request(app).post('/dungeon/round');

    const { turns: _turns, xpGrants: _xp, questProgress: _quests, items: _items, ...result } = ongoing;
    expect(body).toEqual({ ...result, skillXpGrants: [], stateUpdates: { hp: {}, inventoryRemoved: ['last potion'] } });
    expect(buildStateUpdates).toHaveBeenCalledWith('player-1', ['inventoryUsedSlots', 'materialTotals']);
    expect(mergeLootIntoStateUpdates).toHaveBeenCalledWith('player-1', [], ['potions'], expect.anything());
  });

  it('puts the loot of a player who leaves into the backpack', async () => {
    const { body } = await request(app).post('/dungeon/leave');

    expect(body).toEqual({ payout: { loot: [], pendingLootSessionId: null }, stateUpdates: {} });
    expect(mergeLootIntoStateUpdates).toHaveBeenCalledWith('player-1', ['new'], ['stack'], {});
  });
});
