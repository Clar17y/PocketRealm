import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Look, Outcome, Stance } from './animations/animations.types';
import { timeBeat } from './beatTiming';
import { act, react } from './figureMotion';
import { STAGE_HERO } from './fightStageUtils';
import type { StageMove } from './fightStageUtils';

const STANCES: Stance[] = ['charge', 'aim', 'cast', 'stay'];
const OUTCOMES: Outcome[] = ['hit', 'miss', 'blocked'];
const LANDINGS_MS = [0, 60, 140, 200, 220, 260, 320, 400, 600];
const IDS = ['a', 'b', 'c', 'd', 'e'];

/** Refuses what every browser refuses. The one of the tests has no animations at all. */
const animate = vi.fn((keyframes: Keyframe[], { duration, delay }: { duration: number; delay: number }) => {
  const moments = [0, ...keyframes.flatMap(({ offset }) => offset ?? []), 1];
  const isInOrder = moments.every((moment, index) => index === 0 || moment >= moments[index - 1]);
  if (!isInOrder || !(duration > 0) || !Number.isFinite(delay)) throw new TypeError(`${moments} ${duration} ${delay}`);
});

function createFigure(): Element {
  return Object.assign(document.createElement('div'), { animate });
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('CSS', { escape: (text: string) => text });
  animate.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('the motion of the figures', () => {
  it('is never one that the browser refuses, whenever the moves of a round begin and land', () => {
    const own: StageMove = { by: STAGE_HERO, actionId: 'x', label: '', targets: [{ id: 'a', outcome: 'hit' }], pops: [] };
    for (const stance of STANCES) {
      for (const landsMs of LANDINGS_MS) {
        for (const count of [1, 2, 3, 4, 5]) {
          const answers = IDS.slice(0, count).map((by, index): StageMove => ({
            ...own, by, targets: [{ id: STAGE_HERO, outcome: OUTCOMES[index % 3] }], isAnswer: true,
          }));
          const look: Look = { stance, landsMs, parts: [] };
          const { moves } = timeBeat({ key: 1, moves: [own, { ...own, isSecondHit: true }, ...answers], guarding: [] }, () => look);
          for (const id of [STAGE_HERO, ...IDS]) {
            const figure = createFigure();
            const parts = { root: figure, body: figure, figure, pose: id === STAGE_HERO ? figure : null };
            for (const isDuel of [true, false]) act(parts, moves.filter(({ by }) => by === id), isDuel, 1);
            react(parts, id, moves, 0.25);
          }
        }
      }
    }
    expect(animate).toHaveBeenCalled();
  });
});
