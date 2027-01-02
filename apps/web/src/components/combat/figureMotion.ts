import type { Figure, Look } from './animations/animations.types';
import { RETURN_MS, STAY_MS } from './beatTiming';
import type { TimedMove } from './beatTiming';
import { isHeroSide } from './fightStageUtils';
import { posePosition } from './HeroFigure';
import type { HeroPose } from './HeroFigure';
import { FIGURE_PX, placeOf } from './stageShow';

/** A monster of a group only jumps a little forward. */
const SIGN_OF_ATTACK = '-20px 16px';
/** So long a player runs to a monster in a group, before the attack itself begins. */
const RUN_MS = 130;
/** A faster playback would flash or tremble more than three times a second, which can trigger seizures. */
export const MIN_FLASH_PACE = 0.42;

/** In a group a player has to run up first, if it is an attack with a weapon in the hand. */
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

/** Takes back every motion inside an element that has not begun yet. */
export function cutShort(element: Element): void {
  for (const animation of element.getAnimations({ subtree: true })) {
    if (animation.effect?.getComputedTiming().progress === null) animation.cancel();
  }
}

/** How long a figure is on its way, stays there and needs for the way back, in milliseconds. */
type Trip = [going: number, staying: number, returning: number];

function goAndReturn(element: Element | null, translate: string, startsAt: number, trip: Trip, pace: number): void {
  // The browser refuses an animation whose moments are out of order, and with it the whole fight would vanish.
  const [going, staying, returning] = trip.map((ms) => Math.max(0, ms));
  const duration = going + staying + returning;
  play(element, [
    { translate: '0', easing: 'ease-in' },
    { translate, offset: going / duration },
    { translate, offset: (going + staying) / duration, easing: 'ease-out' },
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
    const isPlayerInGroup = !isDuel && isHeroSide(by);
    // A second hit lands before the figure goes back.
    const strikes = (further.at(-1)?.landsAt ?? landsAt) - startsAt;
    const going = isPlayerInGroup ? RUN_MS + 20 : landsAt - startsAt - 10;
    const trip: Trip = isPlayerInGroup ? [going, strikes + STAY_MS - going, RETURN_MS] : [going, strikes + 30 - going, 180];
    goAndReturn(body, isDuel || isPlayerInGroup ? wayOf(charge) : SIGN_OF_ATTACK, startsAt, trip, pace);
    hold(pose, 'strike', startsAt, startsAt + trip[0] + trip[1] + trip[2], pace);
  }

  for (const move of own) {
    const { look: { stance, landsMs }, startsAt, landsAt } = move;
    if (stance !== 'aim' && stance !== 'cast') continue;
    hold(pose, stance === 'aim' ? 'strike' : 'guard', startsAt, landsAt + 160, pace);
    if (!pose) {
      // A monster leans back before it spits or throws.
      goAndReturn(body, '8px -2px', startsAt, [90, landsMs - 260, 110], pace);
    } else if (isDuel && stance === 'aim') {
      goAndReturn(body, wayOf(move), startsAt, [60, landsMs + 20, 160], pace);
    }
  }
}

/** Lets a figure answer what hits it: it staggers, or steps aside. */
export function react(
  { figure }: FigureParts, id: string, moves: TimedMove[], pace: number,
): void {
  const back = isHeroSide(id) ? -1 : 1;
  for (const { actionId, targets, landsAt } of moves) {
    const outcome = targets.find((target) => target.id === id)?.outcome;
    // A heal moves nobody, and neither does what goes on by itself: a burn or a poison.
    if (!outcome || outcome === 'healed' || !actionId) continue;
    if (outcome === 'miss') {
      goAndReturn(figure, `${back * 20}px 0`, landsAt - 90, [100, 110, 180], pace);
    } else {
      goAndReturn(figure, `${back * 6}px 0`, landsAt, [30, 30, 130], pace);
    }
  }
}
