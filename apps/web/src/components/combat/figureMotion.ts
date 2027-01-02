import type { Look } from './animations/animations.types';
import { STAGE_HERO } from './fightStageUtils';
import type { TimedMove } from './fightStageUtils';
import { posePosition } from './HeroFigure';
import type { HeroPose } from './HeroFigure';
import { FIGURE_PX, STEP_BACK_PX } from './stageShow';

/** So long the hero runs to a monster in a group, before the attack itself begins. */
const RUN_MS = 130;
/** How near the hero comes to it, as a share of his own picture. */
const ARM = 0.6;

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

/** The way to the middle of all targets, an arm's length short of it. */
function wayTo(targets: Element[], from: Element): string {
  const start = from.getBoundingClientRect();
  const places = targets.map((target) => target.getBoundingClientRect());
  const mean = (valueOf: (place: DOMRect) => number) => (
    places.reduce((sum, place) => sum + valueOf(place), 0) / places.length
  );
  const across = mean(({ left, width }) => left + width / 2) - (start.left + start.width / 2);
  const down = mean(({ bottom }) => bottom) - start.bottom;
  const share = Math.max(0, 1 - (ARM * start.width) / Math.hypot(across, down));
  return `${across * share}px ${down * share}px`;
}

interface FigureParts {
  root: Element;
  body: Element | null;
  figure: Element | null;
  /** Only a player has one. */
  pose: Element | null;
}

/** Lets a figure make its own moves of a beat: it runs up, steps back to shoot, or raises its staff. */
export function act({ root, body, pose }: FigureParts, own: TimedMove[], reach: string | undefined, pace: number): void {
  const [charge, ...further] = own.filter(({ look }) => look.stance === 'charge');
  if (charge) {
    const { startsAt, landsAt } = charge;
    const stage = root.closest('.fight-stage');
    const targets = charge.targets.flatMap(({ id }) => stage?.querySelector(`[data-figure="${CSS.escape(id)}"]`) ?? []);
    // A second hit lands before the figure goes back.
    const leavesAt = (further.at(-1)?.landsAt ?? landsAt) + 30;
    const times: Times = reach || targets.length === 0
      ? [startsAt, landsAt - 10, leavesAt, leavesAt + 180]
      : [startsAt, startsAt + RUN_MS + 20, leavesAt + 70, leavesAt + 260];
    goAndReturn(body, reach ?? (targets.length > 0 ? wayTo(targets, root) : '0'), times, pace);
    hold(pose, 'strike', startsAt, times[3], pace);
  }

  for (const { by, look: { stance }, startsAt, landsAt } of own) {
    if (stance !== 'aim' && stance !== 'cast') continue;
    hold(pose, stance === 'aim' ? 'strike' : 'guard', startsAt, landsAt + 160, pace);
    const back = by === STAGE_HERO ? -1 : 1;
    if (!pose) {
      // A monster leans back before it spits or throws.
      goAndReturn(body, `${back * 8}px -2px`, [startsAt, startsAt + 90, landsAt - 170, landsAt - 60], pace);
    } else if (reach && stance === 'aim') {
      const step = `${(back * STEP_BACK_PX * 100) / FIGURE_PX}%`;
      goAndReturn(body, step, [startsAt, startsAt + 60, landsAt + 80, landsAt + 240], pace);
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
