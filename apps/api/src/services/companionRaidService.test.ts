import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompanionRaidOrders, RaidParticipant } from '@pocketrealm/shared';

vi.mock('./expeditionRoundService', () => ({
  buildSummonPool: vi.fn(async () => []),
  fetchCombatDataForSnapshot: vi.fn(async () => ({ maxHp: 160, maxStamina: 120, maxMana: 60 })),
  buildParticipantFromSnapshot: vi.fn(async ({ playerId, username, currentHp }) => ({
    playerId, username, hp: currentHp, maxHp: 160, maxStamina: 120, maxMana: 60, availablePotions: [],
  })),
  recordExpeditionKills: vi.fn(),
}));
vi.mock('./gameNumbersService', async () => {
  const { ORIGINAL_GAME_NUMBERS } = await vi.importActual<typeof import('@pocketrealm/shared')>('@pocketrealm/shared');
  return { getGameNumbers: vi.fn(async () => ORIGINAL_GAME_NUMBERS) };
});
vi.mock('./hpService', () => ({ getHpState: vi.fn(async () => ({ isRecovering: false })) }));
vi.mock('./potionService', () => ({
  deductConsumedPotions: vi.fn(async () => ({ fullyConsumedIds: [], partiallyConsumedIds: [] })),
}));
vi.mock('./raidFight', () => ({ fightRaidRounds: vi.fn() }));
vi.mock('./staticDataCacheService', () => ({ getCachedExpeditionMobTemplates: vi.fn(async () => []) }));
vi.mock('./stateUpdateHelpers', async (importOriginal) => ({
  ...await importOriginal<typeof import('./stateUpdateHelpers')>(),
  fetchItemDTOs: vi.fn(async (ids: string[]) => ids.map((id) => ({ id }))),
  fetchInventoryMeta: vi.fn(async () => ({ inventoryUsedSlots: 7, inventoryCapacity: 50 })),
}));
vi.mock('./turnBankService', () => ({ spendPlayerTurnsTx: vi.fn(async () => ({ currentTurns: 700 })) }));

import { mockPrisma } from '../__test__/setup';
import {
  abandonCompanionRaid,
  fightCompanionRaid,
  getCompanionRaids,
  startCompanionRaid,
} from './companionRaidService';
import { recordExpeditionKills } from './expeditionRoundService';
import { getHpState } from './hpService';
import { deductConsumedPotions } from './potionService';
import { fightRaidRounds } from './raidFight';
import { spendPlayerTurnsTx } from './turnBankService';

const NOW = new Date('2027-01-08T12:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;

const companion = (id: string, sortOrder: number, rest = {}) => ({
  id, name: `The ${id}`, role: 'damage', description: '', price: 2500, sortOrder, hp: 300, accuracy: 32, defence: 90,
  magicDefence: 50, dodge: 4, damageMin: 12, damageMax: 32, damageType: 'physical', critChance: 0.05, critDamage: 0,
  stamina: 160, staminaRegen: 22, mana: 50, manaRegen: 5, actions: ['taunt', 'power_strike'], ...rest,
});

const mob = (id: string, hp = 100) => ({ id, name: id, prefix: null, hp, maxHp: 100, activeEffects: [], mobTemplateId: `row-${id}` });
const ROOMS = [
  { roomIndex: 0, roomType: 'trash', mobs: [mob('mob-0-0')] },
  { roomIndex: 1, roomType: 'elite', mobs: [mob('mob-1-0')] },
  { roomIndex: 2, roomType: 'final_boss', mobs: [mob('mob-2-0')] },
];

const member = (playerId: string, rest = {}) => ({
  playerId, username: playerId, currentHp: 100, currentStamina: 50, currentMana: 20, maxHp: 160, maxStamina: 120, maxMana: 60,
  isKnockedOut: false, totalDamage: 100, totalHealing: 0, roomDamage: 30, roomHealing: 0, activeEffects: [],
  threatValue: 12.5, tauntRoundsRemaining: 1, templateRound: 4, ...rest,
});

const raidRow = (rest = {}) => ({
  id: 'raid-1', playerId: 'p1', themeId: 'wolf_pack', status: 'in_progress', attempt: 1, currentRoom: 0, roundNumber: 0,
  rooms: ROOMS, mobs: [mob('mob-0-0')], party: [member('p1'), member('torvin')], roundLogs: [], tokensEarned: 0,
  startedAt: NOW, completedAt: null, player: { seasonId: null }, ...rest,
});

/** What the round loop returns. Every fighter has the same HP afterwards. */
function endFight({ hp = 80, mobs = [mob('mob-0-0', 50)], rounds = 1 } = {}) {
  vi.mocked(fightRaidRounds).mockImplementation(({ room, participants, threatTable, roundNumber }) => ({
    mobs: mobs as never,
    mobsMet: [...room.mobs, mob('summoned') as never],
    fighters: participants.map((p) => ({
      ...p, hp, stamina: 40.8, mana: 11.9, damageDealt: 25, healingDone: 5, templateRound: 5, activeEffects: [], potionsConsumed: [],
    })),
    threatTable: threatTable.map((entry) => ({ ...entry, threat: 37.5, tauntRoundsRemaining: 0 })),
    roundNumber: roundNumber + rounds,
    roundLogs: [{ round: roundNumber + rounds } as never],
  }));
}

const savedRaid = () => mockPrisma.companionRaid.updateMany.mock.lastCall![0].data;

/** Gives an order to the raid as it stands. */
async function fight(orders: Partial<CompanionRaidOrders> = {}) {
  const { id, attempt, currentRoom, roundNumber } = (await mockPrisma.companionRaid.findFirst()) ?? raidRow();
  return fightCompanionRaid('p1', { mode: 'round', id, attempt, currentRoom, roundNumber, ...orders });
}

describe('companionRaidService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now: NOW });
    mockPrisma.player.findUniqueOrThrow.mockResolvedValue({ username: 'Hero', characterLevel: 30, seasonId: null, gold: 40_000 });
    mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.companion.findMany.mockResolvedValue([companion('torvin', 1), companion('ysolde', 2, { hp: 200 })]);
    mockPrisma.companionRaid.findMany.mockResolvedValue([]);
    mockPrisma.companionRaid.findFirst.mockResolvedValue(null);
    mockPrisma.companionRaid.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.companionRaid.create.mockImplementation(async ({ data }: { data: object }) => ({ ...raidRow(), ...data }));
  });
  afterEach(() => vi.useRealTimers());

  describe('getCompanionRaids', () => {
    const past = (themeId: string, currentRoom: number, daysAgo: number, status = 'failed') => (
      { themeId, currentRoom, status, startedAt: new Date(NOW.getTime() - daysAgo * DAY_MS) }
    );

    it('closes a raid for a week after its start once a room was cleared', async () => {
      mockPrisma.companionRaid.findMany.mockResolvedValue([
        past('spider_nest', 4, 2, 'completed'), past('spider_nest', 4, 9, 'completed'),
        past('wolf_pack', 0, 2),
        past('bandit_camp', 3, 8),
      ]);

      const { themes } = await getCompanionRaids('p1');

      expect(themes).toEqual([
        { id: 'spider_nest', opensAt: '2027-01-13T12:00:00.000Z', timesCompleted: 2 },
        { id: 'wolf_pack', opensAt: null, timesCompleted: 0 },
        { id: 'bandit_camp', opensAt: null, timesCompleted: 0 },
        { id: 'corrupted_grove', opensAt: null, timesCompleted: 0 },
      ]);
    });

    it('returns the companions and the raid in progress', async () => {
      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow({ currentRoom: 1 }));

      const { companions, raid } = await getCompanionRaids('p1');

      expect(companions[0]).toMatchObject({ id: 'torvin', price: 2500, actions: ['taunt', 'power_strike'] });
      expect(companions[0]).not.toHaveProperty('sortOrder');
      expect(raid).toMatchObject({
        themeId: 'wolf_pack', currentRoom: 1, roomTypes: ['trash', 'elite', 'final_boss'], mobs: [{ id: 'mob-0-0', hp: 100 }],
      });
      expect(raid).not.toHaveProperty('rooms');
    });
  });

  describe('startCompanionRaid', () => {
    const start = (themeId = 'wolf_pack', ids = ['torvin', 'ysolde']) => startCompanionRaid('p1', themeId, ids);

    it('takes the price and the turns and puts everybody into the first room at full strength', async () => {
      const { raid, turns, stateUpdates } = await start();

      expect(mockPrisma.player.updateMany).toHaveBeenCalledWith({
        where: { id: 'p1', gold: { gte: 5000 } },
        data: { gold: { decrement: 5000 } },
      });
      expect(spendPlayerTurnsTx).toHaveBeenCalledWith(mockPrisma, 'p1', 300);
      expect(turns).toEqual({ currentTurns: 700 });
      expect(stateUpdates).toEqual({ gold: 40_000 });
      expect(raid.party).toMatchObject([
        { playerId: 'p1', username: 'Hero', currentHp: 160, maxHp: 160, currentStamina: 120, currentMana: 60 },
        { playerId: 'torvin', username: 'The torvin', currentHp: 300, maxHp: 300, currentStamina: 160, currentMana: 50 },
        { playerId: 'ysolde', username: 'The ysolde', currentHp: 200, maxHp: 200 },
      ]);
      expect(raid.party.every(({ isKnockedOut, totalDamage }) => !isKnockedOut && totalDamage === 0)).toBe(true);
      expect(raid.roomTypes).toHaveLength(5);
      const { rooms, mobs } = mockPrisma.companionRaid.create.mock.lastCall![0].data;
      expect(mobs).toEqual(rooms[0].mobs);
    });

    it('lets a player go alone', async () => {
      mockPrisma.companion.findMany.mockResolvedValue([]);

      const { raid } = await start('wolf_pack', []);

      expect(raid.party.map(({ playerId }) => playerId)).toEqual(['p1']);
    });

    it.each([
      ['an unknown raid', () => undefined, 'nowhere', 404, 'NOT_FOUND'],
      ['an unknown companion', () => mockPrisma.companion.findMany.mockResolvedValue([companion('torvin', 1)]), 'wolf_pack', 400, 'INVALID_COMPANION'],
      ['a low level', () => mockPrisma.player.findUniqueOrThrow.mockResolvedValue({ characterLevel: 9 }), 'wolf_pack', 400, 'LEVEL_TOO_LOW'],
      ['a player who recovers', () => vi.mocked(getHpState).mockResolvedValueOnce({ isRecovering: true } as never), 'wolf_pack', 400, 'IS_RECOVERING'],
      ['a second raid at the same time', () => mockPrisma.companionRaid.findMany.mockResolvedValue([raidRow()]), 'wolf_pack', 409, 'ALREADY_IN_RAID'],
      ['the same raid in the same week', () => mockPrisma.companionRaid.findMany.mockResolvedValue([raidRow({ status: 'failed', currentRoom: 1 })]), 'wolf_pack', 400, 'RAID_CLOSED'],
      ['a player without the gold', () => mockPrisma.player.updateMany.mockResolvedValue({ count: 0 }), 'wolf_pack', 400, 'INSUFFICIENT_GOLD'],
    ])('refuses %s', async (_name, prepare, themeId, statusCode, code) => {
      prepare();

      await expect(start(themeId)).rejects.toMatchObject({ statusCode, code });
      expect(mockPrisma.companionRaid.create).not.toHaveBeenCalled();
    });
  });

  describe('fightCompanionRaid', () => {
    beforeEach(() => {
      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow());
      mockPrisma.companion.findMany.mockResolvedValue([companion('torvin', 1)]);
      endFight();
    });

    it('fights one round and saves how everybody came out of it', async () => {
      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow({ roundNumber: 3, roundLogs: [{ round: 3 }] }));

      const result = await fight();

      expect(vi.mocked(fightRaidRounds).mock.lastCall![1]).toBe(1);
      expect(result).toMatchObject({ outcome: 'undecided', tokensAwarded: 0, stateUpdates: {} });
      expect(mockPrisma.companionRaid.updateMany.mock.lastCall![0].where).toEqual(
        { id: 'raid-1', status: 'in_progress', attempt: 1, currentRoom: 0, roundNumber: 3 },
      );
      expect(savedRaid()).toMatchObject({ status: 'in_progress', currentRoom: 0, roundNumber: 4, roundLogs: [{ round: 3 }, { round: 4 }] });
      expect(savedRaid().party[1]).toEqual({
        ...member('torvin'), currentHp: 80, currentStamina: 40, currentMana: 11, maxHp: 300, maxStamina: 160, maxMana: 50,
        totalDamage: 125, totalHealing: 5, roomDamage: 55, roomHealing: 5, threatValue: 37.5, tauntRoundsRemaining: 0, templateRound: 5,
      });
      expect(recordExpeditionKills).toHaveBeenCalledWith('wolf_pack', ['p1'], [mob('mob-0-0'), mob('summoned')], [mob('mob-0-0', 50)]);
    });

    it('gives the orders to everybody who stands, and the companions their numbers and actions', async () => {
      const party = [member('p1', { isKnockedOut: true, currentHp: 0 }), member('torvin')];
      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow({ party }));

      await fight({ targetMobId: 'mob-0-0', healTargetId: 'torvin' });

      const { participants, threatTable } = vi.mocked(fightRaidRounds).mock.lastCall![0];
      expect(participants).toHaveLength(1);
      expect(participants[0]).toMatchObject({
        playerId: 'torvin', username: 'The torvin', hp: 100, maxHp: 300, stamina: 50, staminaRegenPerRound: 22, mana: 20,
        targetMobId: 'mob-0-0', healTargetPlayerId: 'torvin', templateRound: 4,
        stats: { damageMin: 12, damageMax: 32, accuracy: 32, defence: 90, damageType: 'physical' },
        template: [{ actionId: 'taunt', sortOrder: 0 }, { actionId: 'power_strike', sortOrder: 1 }],
      } satisfies Partial<Omit<RaidParticipant, 'stats'>> & { stats: object });
      expect(threatTable).toEqual([{ playerId: 'torvin', threat: 12.5, tauntRoundsRemaining: 1 }]);
      expect(savedRaid().party[0]).toEqual(party[0]);
    });

    it('opens the next room after a cleared one, where everybody stands again and has recovered a little', async () => {
      endFight({ hp: 0, mobs: [] });

      const { outcome, tokensAwarded, raid } = await fight();

      // A quarter of the 5 tokens that a guild gets for this room
      expect({ outcome, tokensAwarded }).toEqual({ outcome: 'cleared', tokensAwarded: 1 });
      expect(raid).toMatchObject({ currentRoom: 1, roundNumber: 0, tokensEarned: 1, mobs: [{ id: 'mob-1-0' }], roundLogs: [{ round: 1 }] });
      expect(savedRaid().party[1]).toEqual({
        ...member('torvin'), currentHp: 60, currentStamina: 88, currentMana: 26, maxHp: 300, maxStamina: 160, maxMana: 50,
        totalDamage: 125, totalHealing: 5, roomDamage: 0, threatValue: 0, tauntRoundsRemaining: 0, templateRound: 5,
      });
      expect(mockPrisma.player.update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { expeditionTokens: { increment: 1 } } });
    });

    it('pays more for a room in one go, but not if it began by hand', async () => {
      endFight({ mobs: [], rounds: 9 });
      expect(await fight({ mode: 'room' })).toMatchObject({ tokensAwarded: 2 });
      expect(vi.mocked(fightRaidRounds).mock.lastCall![1]).toBe(100);

      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow({ roundNumber: 2 }));
      expect(await fight({ mode: 'room' })).toMatchObject({ tokensAwarded: 1 });
      expect(vi.mocked(fightRaidRounds).mock.lastCall![1]).toBe(98);
    });

    it('ends the raid after the last room and pays all rooms once more', async () => {
      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow({ currentRoom: 2, tokensEarned: 3 }));
      endFight({ mobs: [] });

      const { raid, tokensAwarded } = await fight();

      // A quarter of 20 for the room and of 33 for all three
      expect(tokensAwarded).toBe(13);
      expect(raid).toMatchObject({ status: 'completed', currentRoom: 2, tokensEarned: 16, roundLogs: [{ round: 1 }] });
      expect(savedRaid()).toMatchObject({ status: 'completed', completedAt: NOW, roundLogs: [] });
    });

    it('begins a lost room again at full strength', async () => {
      endFight({ hp: 0 });

      const { outcome, raid } = await fight();

      expect(outcome).toBe('lost');
      expect(raid).toMatchObject({ status: 'in_progress', attempt: 2, currentRoom: 0, roundNumber: 0, mobs: [{ id: 'mob-0-0', hp: 100 }] });
      expect(raid.party[1]).toMatchObject({ currentHp: 300, currentStamina: 160, isKnockedOut: false, totalDamage: 125, templateRound: 1 });
      expect(mockPrisma.player.update).not.toHaveBeenCalled();
    });

    it('fails the raid with the third lost room', async () => {
      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow({ attempt: 3 }));
      endFight({ hp: 0 });

      expect((await fight()).raid).toMatchObject({ status: 'failed', attempt: 3 });
      expect(savedRaid()).toMatchObject({ status: 'failed', completedAt: NOW });
    });

    it('counts a room as lost that nobody has won after the last round', async () => {
      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow({ roundNumber: 99 }));

      expect(await fight()).toMatchObject({ outcome: 'lost', raid: { attempt: 2, roundNumber: 0 } });
    });

    it.each([
      ['falls', member('p1')],
      ['has fallen before', member('p1', { isKnockedOut: true })],
    ])('counts a room as lost if the player %s and the only companion is not for hire any more', async (_, player) => {
      mockPrisma.companionRaid.findFirst.mockResolvedValue(raidRow({ party: [player, member('torvin')] }));
      mockPrisma.companion.findMany.mockResolvedValue([]);
      endFight({ hp: 0 });

      expect(await fight()).toMatchObject({ outcome: 'lost', raid: { attempt: 2, roundNumber: 0 } });
    });

    it('tells the website which potions are gone', async () => {
      vi.mocked(deductConsumedPotions).mockResolvedValueOnce({ fullyConsumedIds: ['i1'], partiallyConsumedIds: ['i2'] });

      expect((await fight()).stateUpdates).toEqual({ inventoryRemoved: ['i1'], inventoryUpdated: [{ id: 'i2' }], inventoryUsedSlots: 7 });
    });

    it('changes nothing if another request was faster', async () => {
      mockPrisma.companionRaid.updateMany.mockResolvedValue({ count: 0 });
      endFight({ mobs: [] });

      await expect(fight()).rejects.toMatchObject({ statusCode: 409, code: 'CONCURRENT_MODIFICATION' });
      expect(mockPrisma.player.update).not.toHaveBeenCalled();
      expect(deductConsumedPotions).not.toHaveBeenCalled();
      expect(recordExpeditionKills).not.toHaveBeenCalled();
    });

    it.each([{ id: 'raid-0' }, { attempt: 2 }, { currentRoom: 1 }, { roundNumber: 1 }])('refuses an order that was given elsewhere: %o', async (seen) => {
      await expect(fight(seen)).rejects.toMatchObject({ statusCode: 409, code: 'CONCURRENT_MODIFICATION' });
      expect(fightRaidRounds).not.toHaveBeenCalled();
    });

    it('needs a raid', async () => {
      mockPrisma.companionRaid.findFirst.mockResolvedValue(null);

      await expect(fight()).rejects.toMatchObject({ statusCode: 404, code: 'NOT_IN_RAID' });
    });
  });

  describe('abandonCompanionRaid', () => {
    it('ends the raid that the player names', async () => {
      await abandonCompanionRaid('p1', 'raid-1');

      expect(mockPrisma.companionRaid.updateMany).toHaveBeenCalledWith({
        where: { id: 'raid-1', playerId: 'p1', status: 'in_progress' },
        data: { status: 'failed', completedAt: NOW, roundLogs: [] },
      });
    });

    it('refuses a raid that is over', async () => {
      mockPrisma.companionRaid.updateMany.mockResolvedValue({ count: 0 });

      await expect(abandonCompanionRaid('p1', 'raid-0')).rejects.toMatchObject({ statusCode: 409, code: 'CONCURRENT_MODIFICATION' });
    });
  });
});
