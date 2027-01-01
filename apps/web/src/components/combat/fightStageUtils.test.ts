import { describe, expect, it } from 'vitest';
import type { ExpeditionRoundLog, MobActionLogEntry, PlayerAttackEntry } from '@pocketrealm/shared';
import type { LastCombatLogEntry } from '@/app/game/gameController.types';
import { beatOfLogEntry, beatOfRound, STAGE_FOE, STAGE_HERO, warningAt } from './fightStageUtils';

function line(entry: Partial<LastCombatLogEntry>): LastCombatLogEntry {
  return { round: 1, actor: 'combatantA', action: 'attack', message: '', ...entry };
}

/** What the player reads and who steps forward, without the timing. */
function seen({ pops, strikes }: ReturnType<typeof beatOfLogEntry>) {
  return {
    words: pops.map(({ target, text, tone }) => `${target}: ${text} (${tone})`),
    strikes: strikes.map(({ by }) => by),
  };
}

describe('beatOfLogEntry', () => {
  it('shows the damage of a hit, a critical one in gold', () => {
    expect(seen(beatOfLogEntry([line({ roll: 80, damage: 12 })], 0)))
      .toEqual({ words: ['foe: -12 (damage)'], strikes: [STAGE_HERO] });
    expect(seen(beatOfLogEntry([line({ actor: 'combatantB', roll: 99, damage: 30, isCritical: true })], 0)))
      .toEqual({ words: ['hero: -30 (critical)'], strikes: [STAGE_FOE] });
  });

  it('calls a miss by its name on both sides', () => {
    expect(seen(beatOfLogEntry([line({ roll: 3 })], 0)).words).toEqual(['foe: Miss (note)']);
    expect(seen(beatOfLogEntry([line({ actor: 'combatantB', roll: 3 })], 0)).words).toEqual(['hero: Dodged (note)']);
  });

  it('shows an attack that Counter or Ward stopped', () => {
    const blocked = line({ actor: 'combatantB', interactionResult: 'B blocked by Counter' });
    expect(seen(beatOfLogEntry([blocked], 0))).toEqual({ words: ['hero: Blocked (note)'], strikes: [STAGE_FOE] });
    expect(seen(beatOfLogEntry([{ ...blocked, action: 'defend' }], 0))).toEqual({ words: [], strikes: [] });
  });

  it('lets nobody step forward for a bleeding wound or a potion', () => {
    expect(seen(beatOfLogEntry([line({ damage: 4 })], 0))).toEqual({ words: ['foe: -4 (damage)'], strikes: [] });
    expect(seen(beatOfLogEntry([line({ action: 'potion', healAmount: 20, healResourceType: 'stamina' })], 0)))
      .toEqual({ words: ['hero: +20 STA (heal)'], strikes: [] });
  });

  it('lets the same fighter step forward again for a second hit', () => {
    expect(seen(beatOfLogEntry([line({ damage: 9, doubleHit: true })], 0)))
      .toEqual({ words: ['foe: -9 (damage)'], strikes: [STAGE_HERO] });
  });

  it('keeps the guard up for the whole round of a defence', () => {
    const log = [line({ action: 'defend' }), line({ actor: 'combatantB', roll: 50, damage: 5 }), line({ round: 2, roll: 50, damage: 9 })];
    expect(log.map((_, index) => beatOfLogEntry(log, index).isHeroGuarding)).toEqual([true, true, false]);
  });

  it('says that a staggered monster loses its move', () => {
    const lost = line({ actor: 'combatantB', action: 'defend', forcedActionReason: 'staggered' });
    expect(seen(beatOfLogEntry([lost], 0))).toEqual({ words: ['foe: Staggered (note)'], strikes: [] });
  });
});

describe('warningAt', () => {
  const announcement = { damageType: 'physical' as const, expectedDamage: 14 };
  const warning = { actionLabel: 'Heavy Blow', ...announcement };

  it('warns from the announcement until the monster has made its move', () => {
    const log = [
      line({ actor: 'combatantB', roll: 50, damage: 5 }),
      line({ round: 2, actor: 'combatantB', action: 'announce', actionName: 'Heavy Blow', announcement }),
      line({ round: 2, roll: 50, damage: 9 }),
      line({ round: 2, actor: 'combatantB', actionName: 'Heavy Blow', roll: 50, damage: 15 }),
      line({ round: 3, roll: 50, damage: 9 }),
    ];

    expect(log.map((_, index) => warningAt(log, index))).toEqual([undefined, warning, warning, undefined, undefined]);
  });

  it('warns of nothing in the log of a server that announces nothing', () => {
    expect(warningAt([line({ roll: 50, damage: 9 })], 0)).toBeUndefined();
  });
});

const attack: PlayerAttackEntry = {
  playerId: 'p1',
  username: 'Ragnar',
  actionId: 'power_strike',
  actionLabel: 'Power Strike',
  targetMobId: 'wolf',
  targetMobName: 'Young Wolf',
  hitRollValue: 0.4,
  hit: true,
  crit: false,
  totalDamage: 20,
  staminaCost: 5,
  manaCost: 0,
};

function answer(mobId: string, target?: Partial<MobActionLogEntry['targets'][number]>): MobActionLogEntry {
  return {
    mobId,
    mobName: mobId,
    actionId: 'bite',
    actionLabel: 'Howl',
    targetMode: 'single_target',
    wasTelegraphed: false,
    targets: target
      ? [{ playerId: 'p1', username: 'Ragnar', damageTaken: 0, blocked: false, dodged: false, knockedOut: false, ...target }]
      : [],
  };
}

function round(phases: Partial<ExpeditionRoundLog['phases']>): ExpeditionRoundLog {
  return {
    round: 3,
    roomIndex: 0,
    phases: {
      playerAttacks: [],
      defences: [],
      mobActions: [],
      healing: [],
      effectTicks: [],
      outcome: { mobsAlive: 2, mobsKilled: 0, playersAlive: 1, playersKnockedOut: 0, roomCleared: false, wipe: false },
      ...phases,
    },
    telegraphs: [],
  };
}

describe('beatOfRound', () => {
  it('lets the hero strike first and the monsters answer one after the other', () => {
    const { strikes, pops } = beatOfRound(round({
      playerAttacks: [attack],
      mobActions: [answer('wolf', { damageTaken: 7 }), answer('boar', { blocked: true })],
    }));

    expect(strikes.map(({ by }) => by)).toEqual([STAGE_HERO, 'wolf', 'boar']);
    const delays = strikes.map(({ delayMs }) => delayMs);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(new Set(delays).size).toBe(3);
    expect(pops.map(({ target, text }) => `${target}: ${text}`)).toEqual(['wolf: -20', 'hero: -7', 'hero: Blocked']);
  });

  it('shows a second hit after the first and before the answers', () => {
    const { strikes, pops } = beatOfRound(round({
      playerAttacks: [attack, { ...attack, hitRollValue: undefined, totalDamage: 11 }],
      mobActions: [answer('wolf', { damageTaken: 7 })],
    }));

    expect(strikes.map(({ by }) => by)).toEqual([STAGE_HERO, STAGE_HERO, 'wolf']);
    expect(pops.map(({ text }) => text)).toEqual(['-20', '-11', '-7']);
    const delays = pops.map(({ delayMs }) => delayMs);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(new Set(delays).size).toBe(3);
  });

  it('shows the damage of a missed attack where it bounced to', () => {
    const bounce = { targetMobName: 'x', hitChance: 50, hitRollValue: 10, attackerHitScore: 5, defenderAvoidScore: 5 };
    const { pops } = beatOfRound(round({
      playerAttacks: [{
        ...attack,
        splashCascade: [
          { ...bounce, targetMobId: 'boar', hit: false },
          { ...bounce, targetMobId: 'rat', hit: true, totalDamage: 20 },
        ],
      }],
    }));

    expect(pops.map(({ target, text }) => `${target}: ${text}`)).toEqual(['wolf: Miss', 'rat: -20']);
  });

  it('says a word once, however many monsters miss', () => {
    const { pops, strikes } = beatOfRound(round({
      mobActions: [answer('wolf', { dodged: true }), answer('boar', { dodged: true }), answer('rat', { damageTaken: 2 })],
    }));

    expect(pops.map(({ text }) => text)).toEqual(['Dodged', '-2']);
    expect(strikes).toHaveLength(3);
  });

  it('names a defence at the hero and a move without a target at the monster', () => {
    const beat = beatOfRound(round({
      defences: [{ entryType: 'defensive', playerId: 'p1', username: 'Ragnar', actionId: 'ward', actionLabel: 'Ward' }],
      mobActions: [answer('wolf')],
    }));

    expect(beat.isHeroGuarding).toBe(true);
    expect(seen(beat)).toEqual({ words: ['hero: Ward (note)', 'wolf: Howl (note)'], strikes: [] });
  });

  it('shows exhaustion, healing and wounds that go on bleeding', () => {
    const tick = { targetName: 'x', effectName: 'Bleed', damageType: 'physical' as const, hpAfter: 1 };
    const beat = beatOfRound(round({
      playerAttacks: [{
        entryType: 'exhausted',
        playerId: 'p1',
        username: 'Ragnar',
        intendedActionId: 'power_strike',
        intendedActionLabel: 'Power Strike',
        fallbackActionId: 'defend',
        fallbackActionLabel: 'Defend',
        reason: 'stamina',
      }],
      healing: [{ playerId: 'p1', username: 'Ragnar', actionLabel: 'Mend', amountHealed: 15, targetPlayerId: 'p1', targetUsername: 'Ragnar' }],
      effectTicks: [
        { ...tick, targetType: 'mob', targetId: 'wolf', damage: 3 },
        { ...tick, targetType: 'player', targetId: 'p1', damage: 2 },
      ],
    }));

    expect(seen(beat)).toEqual({
      words: ['hero: Exhausted (note)', 'hero: +15 (heal)', 'wolf: -3 (damage)', 'hero: -2 (damage)'],
      strikes: [],
    });
  });
});
