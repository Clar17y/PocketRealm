import { describe, expect, it } from 'vitest';
import type { ExpeditionRoundLog, MobActionLogEntry, PlayerAttackEntry } from '@pocketrealm/shared';
import type { LastCombatLogEntry } from '@/app/game/gameController.types';
import type { Look, Stance } from './animations/animations.types';
import {
  actionIdOf, beatOfLogEntry, beatOfRound, damageLandsAt, isPlayerMove, STAGE_FOE, STAGE_HERO, timeBeat, warningAt,
} from './fightStageUtils';
import type { StageBeat, StageMove } from './fightStageUtils';

function line(entry: Partial<LastCombatLogEntry>): LastCombatLogEntry {
  return { round: 1, actor: 'combatantA', action: 'attack', message: '', ...entry };
}

/** What the player reads, and who attacks whom with what success. */
function seen({ moves }: StageBeat) {
  return {
    words: moves.flatMap(({ pops }) => pops).map(({ target, text, tone }) => `${target}: ${text} (${tone})`),
    attacks: moves.filter(({ actionId, targets }) => actionId && targets.length > 0)
      .map(({ by, targets }) => [by, ...targets.map(({ id, outcome }) => `${outcome} ${id}`)].join(' ')),
  };
}

describe('beatOfLogEntry', () => {
  it('shows the damage of a hit, a critical one in gold', () => {
    expect(seen(beatOfLogEntry([line({ roll: 80, damage: 12 })], 0)))
      .toEqual({ words: ['foe: -12 (damage)'], attacks: ['hero hit foe'] });
    expect(seen(beatOfLogEntry([line({ actor: 'combatantB', roll: 99, damage: 30, isCritical: true })], 0)))
      .toEqual({ words: ['hero: -30 (critical)'], attacks: ['foe hit hero'] });
  });

  it('calls a miss by its name on both sides', () => {
    expect(seen(beatOfLogEntry([line({ roll: 3 })], 0)))
      .toEqual({ words: ['foe: Miss (note)'], attacks: ['hero miss foe'] });
    expect(seen(beatOfLogEntry([line({ actor: 'combatantB', roll: 3 })], 0)))
      .toEqual({ words: ['hero: Dodged (note)'], attacks: ['foe miss hero'] });
  });

  it('shows an attack that Counter or Ward stopped', () => {
    const blocked = line({ actor: 'combatantB', interactionResult: 'B blocked by Counter' });
    expect(seen(beatOfLogEntry([blocked], 0))).toEqual({ words: ['hero: Blocked (note)'], attacks: ['foe blocked hero'] });
    expect(seen(beatOfLogEntry([{ ...blocked, action: 'defend' }], 0))).toEqual({ words: [], attacks: [] });
  });

  it('lets nobody attack for a bleeding wound or a potion', () => {
    const bleed = beatOfLogEntry([line({ action: 'spell', spellName: 'Bleed', damage: 4 })], 0);
    expect(seen(bleed)).toEqual({ words: ['foe: -4 (damage)'], attacks: [] });
    expect(bleed.moves).toMatchObject([{ label: 'Bleed', targets: [{ id: STAGE_FOE }] }]);

    const potion = line({ action: 'potion', actionId: 'use_stamina_potion', healAmount: 20, healResourceType: 'stamina' });
    expect(seen(beatOfLogEntry([potion], 0))).toEqual({ words: ['hero: +20 STA (heal)'], attacks: [] });
  });

  it('aims a move without damage at the opponent if it weakens them', () => {
    const buff = line({ action: 'spell', actionId: 'eagle_eye', spellName: 'Eagle Eye', effectsApplied: [] });
    const weakened = { stat: 'evasion', modifier: -20, duration: 3, target: 'combatantB' as const };

    expect(seen(beatOfLogEntry([buff], 0))).toEqual({ words: [], attacks: [] });
    expect(seen(beatOfLogEntry([{ ...buff, effectsApplied: [weakened] }], 0))).toEqual({ words: [], attacks: ['hero hit foe'] });
  });

  it('makes no move of a line that only tells something', () => {
    expect(beatOfLogEntry([line({ message: 'Young Wolf falls defeated!', actionId: 'light_attack' })], 0).moves).toEqual([]);
  });

  it('lets the same fighter attack again for a second hit', () => {
    expect(seen(beatOfLogEntry([line({ damage: 9, doubleHit: true })], 0)))
      .toEqual({ words: ['foe: -9 (damage)'], attacks: ['hero hit foe'] });
  });

  it('keeps the guard up for the whole round of a defence', () => {
    const log = [line({ action: 'defend' }), line({ actor: 'combatantB', roll: 50, damage: 5 }), line({ round: 2, roll: 50, damage: 9 })];
    expect(log.map((_, index) => beatOfLogEntry(log, index).isHeroGuarding)).toEqual([true, true, false]);
  });

  it('says that a staggered monster loses its move', () => {
    const lost = line({ actor: 'combatantB', action: 'defend', forcedActionReason: 'staggered' });
    expect(seen(beatOfLogEntry([lost], 0))).toEqual({ words: ['foe: Staggered (note)'], attacks: [] });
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
  it('shows the attack of the hero and the answers of the monsters', () => {
    expect(seen(beatOfRound(round({
      playerAttacks: [attack],
      mobActions: [answer('wolf', { damageTaken: 7 }), answer('boar', { blocked: true }), answer('rat', { dodged: true })],
    })))).toEqual({
      words: ['wolf: -20 (damage)', 'hero: -7 (damage)', 'hero: Blocked (note)', 'hero: Dodged (note)'],
      attacks: ['hero hit wolf', 'wolf hit hero', 'boar blocked hero', 'rat miss hero'],
    });
  });

  it('makes one move of an attack that hits several monsters', () => {
    expect(seen(beatOfRound(round({
      playerAttacks: [attack, { ...attack, targetMobId: 'boar', hit: false, totalDamage: 0 }, { ...attack, targetMobId: 'rat', crit: true }],
    })))).toEqual({
      words: ['wolf: -20 (damage)', 'boar: Miss (note)', 'rat: -20 (critical)'],
      attacks: ['hero hit wolf miss boar hit rat'],
    });
  });

  it('sends a missed attack to where it bounced to, with the damage it does there', () => {
    const bounce = { targetMobName: 'x', hitChance: 50, hitRollValue: 10, attackerHitScore: 5, defenderAvoidScore: 5 };
    const splashCascade = [
      { ...bounce, targetMobId: 'boar', hit: false },
      { ...bounce, targetMobId: 'rat', hit: true, totalDamage: 20 },
    ];

    expect(seen(beatOfRound(round({ playerAttacks: [{ ...attack, splashCascade }] }))))
      .toEqual({ words: ['wolf: Miss (note)', 'rat: -20 (damage)'], attacks: ['hero hit rat'] });
    expect(seen(beatOfRound(round({ playerAttacks: [{ ...attack, splashCascade: splashCascade.slice(0, 1) }] }))))
      .toEqual({ words: ['wolf: Miss (note)'], attacks: ['hero miss wolf'] });
  });

  it('says a word once, however many monsters miss', () => {
    expect(seen(beatOfRound(round({
      mobActions: [answer('wolf', { dodged: true }), answer('boar', { dodged: true }), answer('rat', { damageTaken: 2 })],
    })))).toEqual({
      words: ['hero: Dodged (note)', 'hero: -2 (damage)'],
      attacks: ['wolf miss hero', 'boar miss hero', 'rat hit hero'],
    });
  });

  it('raises the guard for a defence and names a move without a target at the monster', () => {
    const beat = beatOfRound(round({
      defences: [{ entryType: 'defensive', playerId: 'p1', username: 'Ragnar', actionId: 'ward', actionLabel: 'Ward' }],
      mobActions: [answer('wolf')],
    }));

    expect(beat.isHeroGuarding).toBe(true);
    expect(beat.moves.map(({ by, label }) => `${by}: ${label}`)).toEqual(['hero: Ward', 'wolf: Howl']);
    expect(seen(beat)).toEqual({ words: ['wolf: Howl (note)'], attacks: [] });
  });

  it('makes no second move of a defence that is also a buff, and no number of nothing', () => {
    const fortify = { playerId: 'p1', username: 'Ragnar', actionLabel: 'Fortify' };
    const beat = beatOfRound(round({
      defences: [{ ...fortify, entryType: 'defensive', actionId: 'fortify' }],
      healing: [
        { ...fortify, amountHealed: 0, targetPlayerId: 'p1', targetUsername: 'Ragnar' },
        { ...fortify, actionLabel: 'Eagle Eye', amountHealed: 0, targetPlayerId: 'p1', targetUsername: 'Ragnar' },
      ],
    }));

    expect(beat.moves.map(({ actionId, pops }) => [actionId, pops])).toEqual([['fortify', []], ['eagle_eye', []]]);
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
      healing: [{ playerId: 'p1', username: 'Ragnar', actionLabel: 'Minor Heal', amountHealed: 15, targetPlayerId: 'p1', targetUsername: 'Ragnar' }],
      effectTicks: [
        { ...tick, targetType: 'mob', targetId: 'wolf', damage: 3 },
        { ...tick, targetType: 'player', targetId: 'p1', damage: 2 },
      ],
    }));

    expect(seen(beat)).toEqual({
      words: ['hero: Exhausted (note)', 'hero: +15 (heal)', 'wolf: -3 (damage)', 'hero: -2 (damage)'],
      attacks: [],
    });
    expect(beat.isHeroGuarding).toBe(true);
  });
});

describe('actionIdOf', () => {
  it('finds the move behind the name that the log of a room has', () => {
    const labels = [
      'Minor Heal', 'Greater Health Potion', 'Cleansing Potion (cleanse Poison)', 'Resist Potion (+20% resist)', 'Elixir of Power (+10 attack)',
    ];
    const ids = labels.map(actionIdOf);

    expect(ids).toEqual(['minor_heal', 'use_hp_potion', 'use_cleanse_potion', 'use_resist_potion', 'use_elixir_of_power']);
    expect(ids.every(isPlayerMove)).toBe(true);
    expect(isPlayerMove(actionIdOf('Something new'))).toBe(false);
  });
});

describe('timeBeat', () => {
  const landsIn = (landsMs: number, stance: Stance = 'charge') => (): Look => ({ stance, landsMs, parts: [] });
  const moveOf = (by: string, changes: Partial<StageMove> = {}): StageMove => ({
    by, actionId: 'x', label: 'x', targets: [], pops: [{ target: by === STAGE_HERO ? 'wolf' : STAGE_HERO, text: '-1', tone: 'damage' }], ...changes,
  });
  const beatOf = (...moves: StageMove[]): StageBeat => ({ key: 1, moves, isHeroGuarding: false });

  it('lets a second hit follow the first, and the monsters one after the other once both have landed', () => {
    for (const stance of ['charge', 'aim'] as const) {
      const { moves } = timeBeat(beatOf(
        moveOf('wolf', { isAnswer: true }), moveOf('boar', { isAnswer: true }), moveOf(STAGE_HERO), moveOf(STAGE_HERO, { isSecondHit: true }),
      ), landsIn(300, stance));

      expect(moves.map(({ by }) => by)).toEqual([STAGE_HERO, STAGE_HERO, 'wolf', 'boar']);
      const [first, second, wolf, boar] = moves;
      expect(first).toMatchObject({ startsAt: 0, landsAt: 300 });
      // One sword can't strike twice at once. A second arrow flies while the first still does.
      if (stance === 'charge') expect(second.startsAt).toBeGreaterThan(first.landsAt);
      else expect(second.startsAt).toBeLessThan(first.landsAt);
      expect(second.landsAt).toBeGreaterThan(first.landsAt);
      expect(wolf.startsAt).toBeGreaterThan(second.landsAt);
      expect(boar.startsAt).toBeGreaterThan(wolf.startsAt);
    }
  });

  it('keeps a round short, however many monsters answer', () => {
    const answers = Array.from({ length: 5 }, (_, index) => moveOf(`mob ${index}`, { isAnswer: true }));
    const { moves } = timeBeat(beatOf(moveOf(STAGE_HERO), ...answers), landsIn(200));

    expect(moves.at(-1)?.startsAt).toBeLessThan(1000);
  });

  it('knows when the health of a figure changes: a wound that bleeds on does not wait for it', () => {
    const wound = { by: STAGE_HERO, label: 'Bleed', targets: [], pops: [{ target: STAGE_HERO, text: '-2', tone: 'damage' as const }] };
    const beat = timeBeat(beatOf(
      moveOf(STAGE_HERO), wound, moveOf('wolf', { isAnswer: true, pops: [] }), moveOf('boar', { isAnswer: true }),
    ), landsIn(300));

    expect(damageLandsAt(beat, 'wolf')).toBe(300);
    expect(damageLandsAt(beat, STAGE_HERO)).toBe(beat.moves[3].landsAt);
    expect(damageLandsAt({ ...beat, moves: beat.moves.slice(0, 2) }, STAGE_HERO)).toBe(300);
    expect(damageLandsAt(beat, 'rat')).toBeUndefined();
    expect(damageLandsAt(undefined, 'wolf')).toBeUndefined();
  });
});
