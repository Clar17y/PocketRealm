import type { Figure, Look, Scene } from './animations/animations.types';
import { PixelCanvas } from './animations/pixelCanvas';
import { STAGE_HERO } from './fightStageUtils';
import type { TimedMove } from './fightStageUtils';

/** The pictures of all fighters are so wide, in art pixels. */
export const FIGURE_PX = 64;
/** In a single fight a figure jumps at its opponent at least so far, and an archer steps back: the arrow needs room. */
const LUNGE_PX = 9;
const STEP_BACK_PX = 12;
/** Pixel art needs no more than thirty pictures a second. */
const FRAME_MS = 30;
/** Where the spells of monsters begin: in front of the middle of their bodies. */
const MONSTER_MUZZLE: NonNullable<Look['muzzle']> = [0.78, 0.5];
/** How far a monster reaches, as a share of its picture. That of a player depends on the weapon. */
const MONSTER_REACH = 1.3;
/** Shares of the hero's picture: here his body ends, so far he may leave the stage, so far below a monster he stays. */
const BODY = 0.9;
const EDGE = 0.1;
const BELOW = 0.8;

export function directionOf({ by }: TimedMove): 1 | -1 {
  return by === STAGE_HERO ? 1 : -1;
}

/**
 * Where a figure makes its move. In a group the hero runs so far that the tip of his weapon reaches the
 * target. Without room at its left, or with several targets, he comes from below, so that he doesn't
 * hide what he hits. A monster of a group stays where it is.
 */
export function placeOf(move: TimedMove, home: Figure, targets: Figure[], isDuel: boolean): Figure {
  const { look: { stance, muzzle } } = move;
  const { x, y, size } = home;
  const direction = directionOf(move);
  if (isDuel && stance === 'aim') return { ...home, x: x - direction * STEP_BACK_PX };
  if (stance !== 'charge' || targets.length === 0 || (!isDuel && direction === -1)) return home;

  const middle = (Math.min(...targets.map((target) => target.x)) + Math.max(...targets.map((target) => target.x + target.size))) / 2;
  const [reach, up] = muzzle ?? [MONSTER_REACH, 0.5];
  if (isDuel) {
    const way = direction * (middle - x - size / 2) - (reach - 0.5) * size;
    return { ...home, x: x + direction * Math.max(LUNGE_PX, way), y: y - direction * 2 };
  }
  const ground = Math.max(...targets.map((target) => target.y + target.size));
  const left = Math.max(-EDGE * size, middle - reach * size);
  if (targets.length === 1 && left + BODY * size <= middle) {
    return { size, x: left, y: ground - targets[0].size / 2 - (1 - up) * size };
  }
  return { size, x: middle - size / 2, y: Math.min(y, ground - (1 - BELOW) * size) };
}

/** Where everybody is who has to do with a move. */
export function sceneOf(
  move: TimedMove,
  figureOf: (id: string) => Figure | undefined,
  isDuel: boolean,
): Scene | undefined {
  const home = figureOf(move.by);
  if (!home) return undefined;
  const targets = move.targets.flatMap(({ id, outcome }) => {
    const figure = figureOf(id);
    return figure ? [{ ...figure, outcome }] : [];
  });
  const direction = directionOf(move);
  const attacker = placeOf(move, home, targets, isDuel);
  const [forward, up] = move.look.muzzle ?? MONSTER_MUZZLE;
  return {
    attacker,
    direction,
    muzzle: {
      x: attacker.x + attacker.size * (direction === 1 ? forward : 1 - forward),
      y: attacker.y + attacker.size * (1 - up),
    },
    targets,
  };
}

/** Draws one moment of an animation. */
export function drawLook(canvas: PixelCanvas, scene: Scene, { parts }: Look, ms: number): void {
  for (const [from, to, part] of parts) {
    if (ms >= from && ms < to) part(canvas, scene, (ms - from) / (to - from), ms - from);
  }
}

interface Act {
  scene: Scene;
  look: Look;
  beginsAt: number;
  endsAt: number;
  pace: number;
}

/** Plays animations on a canvas over the stage, several at once, and rests when none is left. */
export class StageShow {
  private acts: Act[] = [];
  private pixels = new PixelCanvas(1, 1);
  private frame = 0;
  private drawnAt = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** The size of the stage in art pixels, and how large each of them is on the screen. */
  resize(width: number, height: number, pixelSize: number): void {
    const { canvas } = this;
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
      this.pixels = new PixelCanvas(width, height);
    }
    canvas.style.width = `${width * pixelSize}px`;
    canvas.style.height = `${height * pixelSize}px`;
  }

  /** Plays an animation that begins after a while. Below a pace of 1 it runs faster. */
  add(scene: Scene, look: Look, delayMs: number, pace: number): void {
    const beginsAt = performance.now() + delayMs * pace;
    const lastsMs = Math.max(0, ...look.parts.map(([, to]) => to));
    this.acts.push({ scene, look, beginsAt, endsAt: beginsAt + lastsMs * pace, pace });
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  /** Who plays faster than the figures move doesn't see what has not begun yet. */
  cutShort(): void {
    const now = performance.now();
    this.acts = this.acts.filter(({ beginsAt }) => beginsAt <= now);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.acts = [];
  }

  private readonly draw = (now: number): void => {
    const { pixels } = this;
    this.acts = this.acts.filter(({ endsAt }) => now < endsAt);
    if (now - this.drawnAt >= FRAME_MS || this.acts.length === 0) {
      this.drawnAt = now;
      pixels.clear();
      for (const { scene, look, beginsAt, pace } of this.acts) drawLook(pixels, scene, look, (now - beginsAt) / pace);
      this.canvas.getContext('2d')?.putImageData(new ImageData(pixels.bytes, pixels.width, pixels.height), 0, 0);
    }
    this.frame = this.acts.length > 0 ? requestAnimationFrame(this.draw) : 0;
  };
}
