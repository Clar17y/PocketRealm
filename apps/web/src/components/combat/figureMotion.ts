import type { Figure, Look } from './animations/animations.types';
import { STAGE_HERO } from './fightStageUtils';
import type { TimedMove } from './fightStageUtils';
import { posePosition } from './HeroFigure';
import type { HeroPose } from './HeroFigure';
import { FIGURE_PX, placeOf } from './stageShow';

/** A monster of a group only jumps a little forward. */
const SIGN_OF_ATTACK = '-20px 16px';
/** So long the hero runs to a monster in a group, before the attack itself begins. */
const RUN_MS = 130;

/** When a figure leaves its place, arrives somewhere, leaves again and is back, in milliseconds after the beat. */
type Times = [startsAt: number, arrivesAt: number, leavesAt: number, returnsAt: number];

/** In a group the hero has to run up first, if it is an attack with a weapon in the hand. */
export function afterRun(look: Look): Look {
  if (look.stance !== 'charge') return look;
  return {
    ...look,
    landsMs: look.landsMs + RUN_MS,
    parts: look.parts.map(([from, to, part]) => [from + RUN_MS, to + RUN_MS, part]),
  };
}

/** Not in tests, where nothing can move, and not for players who want less motion. */
export function canAnimate(element: Element | null): element is Element {
  return Boolean(element?.animate) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function play(element: Element | null, keyframes: Keyframe[], timing: KeyframeAnimationOptions): void {
  if (canAnimate(element)) element.animate(keyframes, timing);
}

function goAndReturn(element: Element | null, translate: string, times: Times, pace: number): void {
  const [startsAt, arrivesAt, leavesAt, returnsAt] = times;
  const duration = returnsAt - startsAt;
  play(element, [
    { translate: '0', easing: 'ease-in' },
    { translate, offset: (arrivesAt - startsAt) / duration },
    { translate, offset: (leavesAt - startsAt) / duration, easing: 'ease-out' },
    { translate: '0' },
  ], { duration: duration * pace, delay: startsAt * pace });
}

function hold(element: Element | null, pose: HeroPose, from: number, to: number, pace: number): void {
  const frame = { backgroundPosition: posePosition(pose) };
  play(element, [frame, frame], { duration: (to - from) * pace, delay: from * pace });
}

/** Where a figure stands on the stage, in pixels of this size. */
export function placeIn(stage: Element, figure: Element, pixelSize: number): Figure {
  const area = stage.getBoundingClientRect();
  const { left, top, width } = figure.getBoundingClientRect();
  return { x: (left - area.left) / pixelSize, y: (top - area.top) / pixelSize, size: width / pixelSize };
}

interface FigureParts {
  root: Element;
  body: Element | null;
  figure: Element | null;
  /** Only a player has one. */
  pose: Element | null;
}

/** Lets a figure make its own moves of a beat: it runs up, steps back to shoot, or raises its staff. */
export function act({ root, body, pose }: FigureParts, own: TimedMove[], isDuel: boolean, pace: number): void {
  const wayOf = (move: TimedMove) => {
    const stage = root.closest('.fight-stage') ?? root;
    const pixelSize = root.clientWidth / FIGURE_PX;
    const targets = move.targets.flatMap(({ id }) => stage.querySelector(`[data-figure="${CSS.escape(id)}"]`) ?? []);
    const home = placeIn(stage, root, pixelSize);
    const { x, y } = placeOf(move, home, targets.map((target) => placeIn(stage, target, pixelSize)), isDuel);
    return `${(x - home.x) * pixelSize}px ${(y - home.y) * pixelSize}px`;
  };

  const [charge, ...further] = own.filter(({ look }) => look.stance === 'charge');
  if (charge) {
    const { by, startsAt, landsAt } = charge;
    // A second hit lands before the figure goes back.
    const leavesAt = (further.at(-1)?.landsAt ?? landsAt) + 30;
    const isHeroInGroup = !isDuel && by === STAGE_HERO;
    const times: Times = isHeroInGroup
      ? [startsAt, startsAt + RUN_MS + 20, leavesAt + 70, leavesAt + 260]
      : [startsAt, landsAt - 10, leavesAt, leavesAt + 180];
    goAndReturn(body, isDuel || isHeroInGroup ? wayOf(charge) : SIGN_OF_ATTACK, times, pace);
    hold(pose, 'strike', startsAt, times[3], pace);
  }

  for (const move of own) {
    const { look: { stance }, startsAt, landsAt } = move;
    if (stance !== 'aim' && stance !== 'cast') continue;
    hold(pose, stance === 'aim' ? 'strike' : 'guard', startsAt, landsAt + 160, pace);
    if (!pose) {
      // A monster leans back before it spits or throws.
      goAndReturn(body, '8px -2px', [startsAt, startsAt + 90, landsAt - 170, landsAt - 60], pace);
    } else if (isDuel && stance === 'aim') {
      goAndReturn(body, wayOf(move), [startsAt, startsAt + 60, landsAt + 80, landsAt + 240], pace);
    }
  }
}

/** Lets a figure answer what hits it: it staggers, or steps aside. */
export function react(
  { figure }: FigureParts, id: string, moves: TimedMove[], pace: number,
): void {
  const back = id === STAGE_HERO ? -1 : 1;
  for (const { actionId, targets, landsAt } of moves) {
    const outcome = targets.find((target) => target.id === id)?.outcome;
    // What goes on by itself, a burn or a poison, moves nobody.
    if (!outcome || !actionId) continue;
    if (outcome === 'miss') {
      goAndReturn(figure, `${back * 20}px 0`, [landsAt - 90, landsAt + 10, landsAt + 120, landsAt + 300], pace);
    } else {
      goAndReturn(figure, `${back * 6}px 0`, [landsAt, landsAt + 30, landsAt + 60, landsAt + 190], pace);
    }
  }
}
