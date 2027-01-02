import { describe, expect, it } from 'vitest';
import type { Look, Stance } from './animations/animations.types';
import { effectsLandAt, flashesAt, healthSteps, RAID_ROUND_MS, ROUND_MS, timeBeat } from './beatTiming';
import { STAGE_HERO, stageAlly } from './fightStageUtils';
import type { StageBeat, StageMove } from './fightStageUtils';

const ALLY = stageAlly('nim');

const landsIn = (landsMs: number, stance: Stance = 'charge') => (): Look => ({ stance, landsMs, parts: [] });

function hurt(target: string, damage: number): StageMove['pops'] {
  return [{ target, text: `-${damage}`, tone: 'damage', hp: -damage }];
}

/** An attack, or what goes on by itself when there is no action. */
function moveOf(by: string, pops: StageMove['pops'] = [], changes: Partial<StageMove> = {}): StageMove {
  return { by, actionId: 'x', label: 'x', targets: pops.map(({ target }) => ({ id: target, outcome: 'hit' })), pops, ...changes };
}

const isAnswer = { isAnswer: true };
const isWound = { actionId: undefined };

function beatOf(...moves: StageMove[]): StageBeat {
  return { key: 1, moves, guarding: [] };
}

describe('timeBeat', () => {
  it('lets a second hit follow the first, and the monsters one after the other once both have landed', () => {
    for (const stance of ['charge', 'aim'] as const) {
      const { moves } = timeBeat(beatOf(
        moveOf('wolf', [], isAnswer), moveOf('boar', [], isAnswer), moveOf(STAGE_HERO), moveOf(STAGE_HERO, [], { isSecondHit: true }),
      ), landsIn(200, stance));

      expect(moves.map(({ by }) => by)).toEqual([STAGE_HERO, STAGE_HERO, 'wolf', 'boar']);
      const [first, second, wolf, boar] = moves;
      expect(first).toMatchObject({ startsAt: 0, landsAt: 200 });
      // One sword can't strike twice at once. A second arrow flies while the first still does.
      if (stance === 'charge') expect(second.startsAt).toBeGreaterThan(first.landsAt);
      else expect(second.startsAt).toBeLessThan(first.landsAt);
      expect(second.landsAt).toBeGreaterThan(first.landsAt);
      expect(wolf.startsAt).toBeGreaterThan(second.landsAt);
      expect(boar.startsAt).toBeGreaterThan(wolf.startsAt);
    }
  });

  it('lets the members of a party begin one after the other, each with their own second hit', () => {
    const { moves } = timeBeat(beatOf(
      moveOf(STAGE_HERO), moveOf(STAGE_HERO, [], { isSecondHit: true }), moveOf(ALLY), moveOf('wolf', [], isAnswer),
    ), landsIn(200), RAID_ROUND_MS);

    const [first, second, ally, wolf] = moves;
    expect(ally.by).toBe(ALLY);
    expect(ally.startsAt).toBeGreaterThan(first.startsAt);
    expect(ally.startsAt).toBeLessThan(first.landsAt);
    expect(second.startsAt).toBeGreaterThan(first.landsAt);
    expect(wolf.startsAt).toBeGreaterThan(Math.max(second.landsAt, ally.landsAt));
  });

  it('lets wounds bleed on once everybody has acted, and still in this round', () => {
    for (const landsMs of [100, 500]) {
      const { moves } = timeBeat(beatOf(
        moveOf(STAGE_HERO, [], isWound), moveOf(STAGE_HERO), moveOf('wolf', [], isAnswer), moveOf('boar', [], isAnswer),
      ), (move) => landsIn(move.actionId ? landsMs : 80)());

      const wound = moves.at(-1);
      expect(wound?.actionId).toBeUndefined();
      expect(wound?.landsAt).toBeGreaterThanOrEqual(Math.max(...moves.map(({ landsAt }) => landsAt)));
      expect(wound?.landsAt).toBeLessThan(ROUND_MS);
    }
    expect(timeBeat(beatOf(moveOf(STAGE_HERO, [], isWound)), landsIn(80)).moves[0].startsAt).toBe(0);
  });
});

describe('healthSteps', () => {
  const beat = timeBeat(beatOf(
    moveOf(STAGE_HERO, hurt('wolf', 20)), moveOf(ALLY, hurt('wolf', 30)),
    moveOf('wolf', hurt(STAGE_HERO, 7), isAnswer), moveOf(STAGE_HERO, hurt(STAGE_HERO, 2), isWound),
  ), landsIn(200));
  const healthOf = (id: string, from: number, to: number) => healthSteps(beat, id, from, to).map(({ hp }) => hp);

  it('takes each blow away when it lands', () => {
    const [hero, ally, wolf, wound] = beat.moves.map(({ landsAt }) => landsAt);

    expect(healthSteps(beat, 'wolf', 90, 40)).toEqual([{ at: hero, hp: 70 }, { at: ally, hp: 40 }, { at: wolf, hp: 40 }]);
    expect(healthSteps(beat, STAGE_HERO, 50, 41)).toEqual([{ at: hero, hp: 50 }, { at: wolf, hp: 43 }, { at: wound, hp: 41 }]);
  });

  it('ends with what the server says, whatever the numbers add up to', () => {
    // The wolf has healed itself, and no number tells it.
    expect(healthOf('wolf', 90, 65)).toEqual([70, 40, 65]);
    // It only falls if it is dead in the end, and then with the blow that is one too many.
    expect(healthOf('wolf', 15, 5)).toEqual([1, 1, 5]);
    expect(healthOf('wolf', 45, 0)).toEqual([25, 0, 0]);
  });

  it('has nothing to show for somebody whom nothing concerns', () => {
    expect(healthOf('boar', 50, 40)).toEqual([]);
    expect(healthOf('wolf', 50, 50)).toEqual([]);
    expect(healthSteps(undefined, 'wolf', 50, 40)).toEqual([]);
  });
});

describe('flashesAt', () => {
  it('lets only those flash who are hurt first on their side', () => {
    const beat = timeBeat(beatOf(
      moveOf(STAGE_HERO, [...hurt('wolf', 20), ...hurt('rat', 20)]), moveOf(ALLY, [...hurt('wolf', 30), ...hurt('boar', 30)]),
      moveOf('wolf', hurt(ALLY, 7), isAnswer), moveOf('boar', hurt(STAGE_HERO, 7), isAnswer),
    ), landsIn(200));
    const [first, , answer] = beat.moves.map(({ landsAt }) => landsAt);

    expect(['wolf', 'rat', 'boar', ALLY, STAGE_HERO].map((id) => flashesAt(beat, id)))
      .toEqual([first, first, undefined, answer, undefined]);
  });
});

describe('effectsLandAt', () => {
  it('waits for the first move that is aimed at a figure, not for a wound', () => {
    const beat = timeBeat(beatOf(moveOf('wolf', hurt('wolf', 2), isWound), moveOf(STAGE_HERO, hurt('wolf', 20))), landsIn(300));

    expect(effectsLandAt(beat, 'wolf')).toBe(300);
    expect(effectsLandAt(beat, STAGE_HERO)).toBeUndefined();
    expect(effectsLandAt(undefined, 'wolf')).toBeUndefined();
  });

  it('waits for the move of the party that brings the effect', () => {
    const beat = timeBeat(beatOf(
      moveOf(STAGE_HERO, hurt('wolf', 20)), moveOf(ALLY, hurt('wolf', 30), { actionId: 'frost_nova' }), moveOf('wolf', hurt(ALLY, 5), isAnswer),
    ), landsIn(300));
    const [first, nova] = beat.moves.map(({ landsAt }) => landsAt);

    expect(effectsLandAt(beat, 'wolf', [{ name: 'Frozen' }])).toBe(nova);
    // It bleeds since an earlier round.
    expect(effectsLandAt(beat, 'wolf', [{ name: 'Bleed' }])).toBe(first);
  });

  it('waits for the own move of a monster that aims at nobody, or at which nobody aims', () => {
    const beat = timeBeat(beatOf(
      moveOf(STAGE_HERO, hurt('wolf', 20)), moveOf('wolf', [], isAnswer), moveOf('boar', hurt(STAGE_HERO, 5), isAnswer),
    ), landsIn(300));
    const [, wolf, boar] = beat.moves.map(({ landsAt }) => landsAt);

    expect(effectsLandAt(beat, 'wolf')).toBe(wolf);
    expect(effectsLandAt(beat, 'boar')).toBe(boar);
  });
});
