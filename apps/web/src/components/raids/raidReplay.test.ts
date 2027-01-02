import { describe, expect, it } from 'vitest';
import { EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import type {
  CompanionRaidData,
  ExpeditionMobInfo,
  ExpeditionRoundLog,
  HealingEntry,
  MobActionLogEntry,
  PlayerAttackEntry,
  RaidMemberData,
} from '@pocketrealm/shared';
import { MIN_FLASH_PACE } from '@/components/combat/figureMotion';
import { paceOf, replayFight } from './raidReplay';

const THEME = EXPEDITION_THEMES_BY_ID.get('wolf_pack')!;

function mob(id: string, hp: number, changes: Partial<ExpeditionMobInfo> = {}): ExpeditionMobInfo {
  return { id, name: 'Timber Wolf', prefix: null, hp, maxHp: 100, activeEffects: [], ...changes };
}

function member(playerId: string, currentHp: number): RaidMemberData {
  return {
    playerId, username: playerId, currentHp, currentStamina: 50, currentMana: 20, maxHp: 100, maxStamina: 100, maxMana: 50,
    isKnockedOut: false, totalDamage: 0, totalHealing: 0, roomDamage: 0, roomHealing: 0, activeEffects: [], threatValue: 0,
  };
}

const RAID: CompanionRaidData = {
  id: 'raid-1',
  themeId: THEME.id,
  status: 'in_progress',
  attempt: 1,
  currentRoom: 0,
  roomTypes: ['trash', 'final_boss'],
  roundNumber: 1,
  mobs: [mob('wolf', 50), mob('boar', 40)],
  party: [member('me', 30), member('torvin', 80)],
  roundLogs: [],
  tokensEarned: 0,
};
const NEXT_ROOM = { ...RAID, currentRoom: 1, roundNumber: 0, mobs: [mob('next', 100)], party: [member('me', 90), member('torvin', 90)] };

function hit(playerId: string, targetMobId: string, totalDamage: number, targetMobName = 'x'): PlayerAttackEntry {
  return {
    playerId, username: playerId, actionId: 'power_strike', actionLabel: 'Power Strike', targetMobId, targetMobName,
    hitRollValue: 0.4, hit: true, crit: false, totalDamage, staminaCost: 5, manaCost: 0,
  };
}

function heal(playerId: string, targetPlayerId: string, amountHealed: number): HealingEntry {
  return { playerId, username: playerId, actionLabel: 'Heal Ally', amountHealed, targetPlayerId, targetUsername: targetPlayerId };
}

/** What a monster does: it hits somebody, or does something else. */
function act(mobId: string, actionId: string, hits: Record<string, number> = {}, mobName = 'x'): MobActionLogEntry {
  return {
    mobId, mobName, actionId, actionLabel: actionId, targetMode: 'single_target', wasTelegraphed: false,
    targets: Object.entries(hits).map(([playerId, damageTaken]) => (
      { playerId, username: playerId, damageTaken, blocked: false, dodged: false, knockedOut: false }
    )),
  };
}

function round(number: number, phases: Partial<ExpeditionRoundLog['phases']> = {}): ExpeditionRoundLog {
  return {
    round: number,
    roomIndex: 0,
    phases: {
      playerAttacks: [], defences: [], mobActions: [], healing: [], effectTicks: [],
      outcome: { mobsAlive: 2, mobsKilled: 0, playersAlive: 2, playersKnockedOut: 0, roomCleared: false, wipe: false },
      ...phases,
    },
    telegraphs: [],
  };
}

/** Everybody on the stage after each round, with their health. */
function healthIn(moments: CompanionRaidData[]): Record<string, number>[] {
  return moments.map(({ mobs, party }) => Object.fromEntries([
    ...party.map(({ playerId, currentHp }) => [playerId, currentHp]),
    ...mobs.map(({ id, hp }) => [id, hp]),
  ]));
}

describe('replayFight', () => {
  it('shows the raid of the server after a single round, with the monsters that fell in it', () => {
    const after = { ...RAID, roundNumber: 2, mobs: [mob('boar', 15), mob('called', 70)] };

    expect(replayFight(RAID, { raid: after, outcome: 'undecided' }))
      .toEqual([{ ...after, mobs: [mob('wolf', 0), mob('boar', 15), mob('called', 70)] }]);
  });

  it('works out from the log how each round of a decided room ended', () => {
    const roundLogs = [
      round(1, { playerAttacks: [hit('me', 'boar', 60)] }),
      round(2, {
        playerAttacks: [hit('me', 'wolf', 55), hit('torvin', 'boar', 10)],
        mobActions: [act('boar', 'bite', { me: 12 })],
        healing: [heal('torvin', 'me', 5)],
        effectTicks: [{
          targetType: 'mob', targetId: 'boar', targetName: 'x', effectName: 'Bleed', damage: 4, damageType: 'physical', hpAfter: 26,
        }],
      }),
      round(3, { playerAttacks: [hit('me', 'boar', 20)] }),
    ];
    const moments = replayFight(RAID, { raid: { ...NEXT_ROOM, roundLogs }, outcome: 'cleared' });

    expect(healthIn(moments)).toEqual([
      { me: 23, torvin: 80, wolf: 0, boar: 26 },
      // The wolf has fallen a round ago. That the boar is dead says the server, whatever the numbers add up to.
      { me: 23, torvin: 80, boar: 0 },
    ]);
    expect(moments.map(({ currentRoom, roundNumber, roundLogs: known }) => [currentRoom, roundNumber, known.length]))
      .toEqual([[0, 2, 2], [0, 3, 3]]);
  });

  it('shows who falls in a lost room, and that the enemies still stand', () => {
    const roundLogs = [
      round(2, { mobActions: [act('wolf', 'bite', { me: 35 })] }),
      round(3, { mobActions: [act('wolf', 'bite', { torvin: 50 }), act('boar', 'bite', { torvin: 40 })] }),
    ];
    const moments = replayFight(RAID, { raid: { ...RAID, attempt: 2, roundNumber: 0, roundLogs }, outcome: 'lost' });

    expect(healthIn(moments)).toEqual([{ me: 0, torvin: 80, wolf: 50, boar: 40 }, { me: 0, torvin: 0, wolf: 50, boar: 40 }]);
    expect(moments.map(({ party }) => party.map(({ isKnockedOut }) => isKnockedOut))).toEqual([[true, false], [true, true]]);
    expect(moments.map(({ attempt }) => attempt)).toEqual([1, 1]);
  });

  it('shows the helpers of a boss from the round in which it calls them', () => {
    const { regularAdd, casterAdd } = THEME;
    const roundLogs = [
      round(2, { mobActions: [act('boss', 'boss_summon_adds')] }),
      round(3, {
        playerAttacks: [hit('me', 'add-1', 20, regularAdd.name)],
        mobActions: [act('add-2', 'bite', { torvin: 5 }, casterAdd.name)],
      }),
      round(4),
    ];
    const before = { ...RAID, mobs: [mob('boss', 90, { name: THEME.finalBoss.mob.name })] };
    const moments = replayFight(before, { raid: { ...NEXT_ROOM, roundLogs }, outcome: 'cleared' });

    expect(healthIn(moments)).toEqual([
      { me: 30, torvin: 80, boss: 90, 'add-1': regularAdd.hp, 'add-2': casterAdd.hp },
      { me: 30, torvin: 75, boss: 90, 'add-1': regularAdd.hp - 20, 'add-2': casterAdd.hp },
      { me: 30, torvin: 75, boss: 0, 'add-1': 0, 'add-2': 0 },
    ]);
  });

  it('adds what a boss heals itself, which no log tells', () => {
    const before = { ...RAID, mobs: [mob('boss', 900, { maxHp: 1000 })] };
    const roundLogs = [2, 3, 4].map((number) => round(number, { mobActions: [act('boss', 'boss_regenerate')] }));
    const moments = replayFight(before, { raid: { ...RAID, roundLogs }, outcome: 'lost' });

    expect(moments.map(({ mobs }) => mobs[0].hp)).toEqual([980, 1000, 1000]);
  });
});

describe('paceOf', () => {
  it('gives a single round its time, and plays the rounds of a long fight faster', () => {
    const paces = [1, 2, 15, 100].map(paceOf);

    expect(paces[0]).toBe(1);
    expect(paces).toEqual([...paces].sort((one, other) => other - one));
    expect(new Set(paces).size).toBe(4);
    // Below that, nobody would flash any more when they are hit.
    expect(Math.min(...paces)).toBeGreaterThanOrEqual(MIN_FLASH_PACE);
  });
});
