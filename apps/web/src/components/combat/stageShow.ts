import type { Figure, Look, Scene } from './animations/animations.types';
import { PixelCanvas } from './animations/pixelCanvas';
import { STAGE_HERO } from './fightStageUtils';
import type { TimedMove } from './fightStageUtils';

/** The pictures of all fighters are so wide, in art pixels. */
export const FIGURE_PX = 64;
/** An archer needs room for the arrow between two fighters that stand close together. */
export const STEP_BACK_PX = 12;
/** Pixel art needs no more than thirty pictures a second. */
const FRAME_MS = 30;
/** Where the spells of monsters begin: in front of the middle of their bodies. */
const MONSTER_MUZZLE: NonNullable<Look['muzzle']> = [0.78, 0.5];

/** Where everybody stands who has to do with a move. */
export function sceneOf(
  { by, targets, look }: TimedMove,
  figureOf: (id: string) => Figure | undefined,
  isDuel: boolean,
): Scene | undefined {
  const place = figureOf(by);
  if (!place) return undefined;
  const direction = by === STAGE_HERO ? 1 : -1;
  const back = isDuel && look.stance === 'aim' ? STEP_BACK_PX : 0;
  const attacker = { ...place, x: place.x - back * direction };
  const [forward, up] = look.muzzle ?? MONSTER_MUZZLE;
  return {
    attacker,
    direction,
    muzzle: {
      x: attacker.x + attacker.size * (direction === 1 ? forward : 1 - forward),
      y: attacker.y + attacker.size * (1 - up),
    },
    targets: targets.flatMap(({ id, outcome }) => {
      const figure = figureOf(id);
      return figure ? [{ ...figure, outcome }] : [];
    }),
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
