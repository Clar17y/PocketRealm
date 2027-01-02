import { describe, expect, it } from 'vitest';
import type { Look, Stance } from './animations/animations.types';
import type { TimedMove } from './beatTiming';
import { STAGE_FOE, STAGE_HERO, stageAlly } from './fightStageUtils';
import { placeOf, sceneOf } from './stageShow';

const SWORD: Look['muzzle'] = [1.4, 0.5];

function move(stance: Stance, by = STAGE_HERO, muzzle?: Look['muzzle']): TimedMove {
  const targets = [{ id: by === STAGE_HERO ? STAGE_FOE : STAGE_HERO, outcome: 'hit' as const }];
  return { by, actionId: 'x', label: 'x', targets, pops: [], look: { stance, landsMs: 200, parts: [], muzzle }, startsAt: 0, landsAt: 200 };
}

/** A figure of 64 art pixels, or one of a crowd. */
function at(x: number, y: number, size = 64) {
  return { x, y, size };
}

describe('placeOf', () => {
  it('lets two fighters jump at each other, further the more room is between them', () => {
    const [hero, near, far] = [at(0, 40), at(64, 40), at(200, 40)];

    expect(placeOf(move('charge', STAGE_HERO, SWORD), hero, [near], true).x).toBe(9);
    // The tip of the sword reaches the middle of the opponent.
    expect(placeOf(move('charge', STAGE_HERO, SWORD), hero, [far], true).x + 1.4 * 64).toBeCloseTo(232);
    expect(placeOf(move('charge', STAGE_FOE), far, [hero], true).x).toBeLessThan(200);
    expect(placeOf(move('charge', STAGE_FOE), far, [hero], true).x).toBeGreaterThan(32);
  });

  it('lets an archer step back from a single opponent only', () => {
    const [hero, foe] = [at(0, 40), at(64, 40)];

    expect(placeOf(move('aim'), hero, [foe], true).x).toBeLessThan(0);
    expect(placeOf(move('aim', STAGE_FOE), foe, [hero], true).x).toBeGreaterThan(64);
    expect(placeOf(move('aim'), hero, [foe], false)).toEqual(hero);
    expect(placeOf(move('cast'), hero, [foe], true)).toEqual(hero);
  });

  it('lets the hero strike from beside a monster of a group, or from below it', () => {
    const hero = at(4, 200);
    const place = (...targets: ReturnType<typeof at>[]) => placeOf(move('charge', STAGE_HERO, SWORD), hero, targets, false);

    const beside = place(at(190, 30, 42));
    expect(beside.x + 1.4 * 64).toBeCloseTo(211);
    expect(beside.y + 32).toBeCloseTo(51);

    // No room at the left edge of the stage, and no place from where one sword reaches two.
    for (const below of [place(at(10, 30, 42)), place(at(10, 30, 42), at(190, 30, 42))]) {
      expect(below.y).toBeGreaterThan(30 + 42 / 2);
      expect(below.y).toBeLessThan(hero.y);
    }
  });

  it('leaves the monsters of a group where they are, and whoever has no target', () => {
    const [hero, wolf] = [at(0, 200), at(40, 20)];

    expect(placeOf(move('charge', 'wolf'), wolf, [hero], false)).toEqual(wolf);
    expect(placeOf(move('charge'), hero, [], false)).toEqual(hero);
  });
});

describe('sceneOf', () => {
  const figures: Record<string, ReturnType<typeof at>> = { [STAGE_HERO]: at(0, 40), [STAGE_FOE]: at(100, 40) };
  const figureOf = (id: string) => figures[id];

  it('turns everybody on the right side round', () => {
    const mine = sceneOf(move('cast', STAGE_HERO, [1, 0.5]), figureOf, true);
    const theirs = sceneOf(move('cast', STAGE_FOE, [1, 0.5]), figureOf, true);
    const ally = sceneOf({ ...move('cast', stageAlly('nim'), [1, 0.5]), targets: [] }, () => at(0, 40), false);

    expect(mine).toMatchObject({ direction: 1, muzzle: { x: 64, y: 72 }, targets: [{ x: 100, outcome: 'hit' }] });
    expect(theirs).toMatchObject({ direction: -1, muzzle: { x: 100, y: 72 }, targets: [{ x: 0, outcome: 'hit' }] });
    expect(ally).toMatchObject({ direction: 1, muzzle: { x: 64, y: 72 } });
  });

  it('shows nothing of a fighter who is not on the stage', () => {
    expect(sceneOf(move('cast', 'gone'), figureOf, true)).toBeUndefined();
  });
});
