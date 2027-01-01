import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import type { ExpeditionMobState, ExpeditionRoomDefinition, RaidParticipant, RaidRoundInput, RaidRoundResult } from '@pocketrealm/shared';

vi.mock('@pocketrealm/game-engine', () => ({ resolveRaidRound: vi.fn() }));

import { resolveRaidRound } from '@pocketrealm/game-engine';
import { fightRaidRounds, updateRoomMobs } from './raidFight';

const mob = (id: string, hp = 100) => ({ id, hp, maxHp: 100, activeEffects: [], actionTemplate: [] }) as unknown as ExpeditionMobState;
const room = (mobs: ExpeditionMobState[], roomIndex = 0): ExpeditionRoomDefinition => ({ roomIndex, roomType: 'trash', mobs });
const potion = { templateId: 'potion', name: 'Potion', healAmount: 50, potionType: 'hp' as const };

const member = (playerId: string, rest: Partial<RaidParticipant> = {}) => ({
  playerId, hp: 100, stamina: 50, mana: 20, templateRound: 1, activeEffects: [], availablePotions: [], ...rest,
}) as unknown as RaidParticipant;

/** Every member deals 10 damage and loses 30 HP in each round. Whoever still has a potion drinks it. */
function playRound(mobsAfter: (round: number) => ExpeditionMobState[]) {
  vi.mocked(resolveRaidRound).mockImplementation((input: RaidRoundInput) => {
    const after = mobsAfter(input.roundNumber);
    return {
      mobsAfter: after,
      participantResults: input.participants.map((p) => ({
        playerId: p.playerId,
        hpAfter: Math.max(0, p.hp - 30),
        staminaAfter: p.stamina - 5,
        manaAfter: p.mana,
        templateRoundAfter: p.templateRound + 1,
        activeEffectsAfter: [],
        damageDealt: 10,
        healingDone: 1,
        potionsConsumed: p.availablePotions.slice(0, 1),
      })),
      threatTableAfter: input.threatTable.map((entry) => ({ ...entry, threat: entry.threat + 10 })),
      roomCleared: after.every(({ hp }) => hp <= 0),
      allPlayersDead: input.participants.every((p) => p.hp <= 30),
      roundLog: { round: input.roundNumber, roomIndex: 0 },
    } as unknown as RaidRoundResult;
  });
}

const fight = (participants: RaidParticipant[], maxRounds: number, rest: { roundNumber?: number; mobs?: ExpeditionMobState[] } = {}) => fightRaidRounds({
  room: room(rest.mobs ?? [mob('a'), mob('b')], 3),
  participants,
  threatTable: participants.map(({ playerId }) => ({ playerId, threat: 5, tauntRoundsRemaining: 0 })),
  roundNumber: rest.roundNumber ?? 0,
  summonPool: [],
  numbers: ORIGINAL_GAME_NUMBERS,
}, maxRounds);

describe('fightRaidRounds', () => {
  beforeEach(() => vi.clearAllMocks());

  it('fights until no enemy is left and adds up what everybody did', () => {
    playRound((round) => (round < 3 ? [mob('b', 10)] : [mob('b', 0)]));

    const result = fight([member('p1')], 100);

    expect(result).toMatchObject({ mobs: [], roundNumber: 3, threatTable: [{ playerId: 'p1', threat: 35 }] });
    expect(result.fighters).toMatchObject([{ hp: 10, stamina: 35, templateRound: 4, damageDealt: 30, healingDone: 3 }]);
    expect(result.roundLogs).toEqual([1, 2, 3].map((round) => ({ round, roomIndex: 3 })));
  });

  it('names everybody the party met, also who was summoned and fell on the way', () => {
    playRound((round) => [[mob('b', 90), mob('summoned')], [mob('b', 60), mob('summoned', 20)], [mob('b', 30)]][round - 1]);

    const result = fight([member('p1')], 3, { mobs: [mob('a'), mob('b'), mob('fallen', 0)] });

    expect(result.mobs).toEqual([mob('b', 30)]);
    expect(result.mobsMet).toEqual([mob('a'), mob('b'), mob('summoned')]);
  });

  it('goes on after the last round of the room and stops when no more are allowed', () => {
    playRound(() => [mob('a')]);

    const result = fight([member('p1')], 2, { roundNumber: 7 });

    expect(result.roundNumber).toBe(9);
    expect(result.mobs).toEqual([mob('a')]);
    expect(vi.mocked(resolveRaidRound).mock.calls.map(([{ roundNumber }]) => roundNumber)).toEqual([8, 9]);
  });

  it('leaves out who has fallen and ends when nobody stands', () => {
    playRound(() => [mob('a')]);

    const result = fight([member('p1', { hp: 30 }), member('p2', { hp: 60 })], 100);

    expect(result.roundNumber).toBe(2);
    expect(result.fighters.map(({ playerId, hp, damageDealt }) => [playerId, hp, damageDealt])).toEqual([['p1', 0, 10], ['p2', 0, 20]]);
    expect(vi.mocked(resolveRaidRound).mock.calls[1][0].participants.map(({ playerId }) => playerId)).toEqual(['p2']);
  });

  it('takes a used potion out of the bag without touching what it was given', () => {
    playRound(() => [mob('a')]);
    const player = member('p1', { availablePotions: [potion, potion] });

    const result = fight([player], 3);

    expect(result.fighters[0].potionsConsumed).toHaveLength(2);
    expect(result.fighters[0].availablePotions).toEqual([]);
    expect(player.availablePotions).toHaveLength(2);
  });

  it('fights no round without an enemy', () => {
    expect(fight([member('p1')], 100, { mobs: [mob('a', 0)] })).toMatchObject({ mobs: [], roundNumber: 0, roundLogs: [] });
    expect(resolveRaidRound).not.toHaveBeenCalled();
  });
});

describe('updateRoomMobs', () => {
  it('keeps the fallen with 0 HP, adds the summoned and leaves other rooms alone', () => {
    const rooms = [room([mob('a')]), room([mob('b'), mob('c')], 1)];

    const after = updateRoomMobs(rooms, 1, [mob('c', 40), mob('summoned')]);

    expect(after[0]).toBe(rooms[0]);
    expect(after[1].mobs.map(({ id, hp }) => [id, hp])).toEqual([['b', 0], ['c', 40], ['summoned', 100]]);
  });
});
