import type { PixelCanvas, Point } from './pixelCanvas';

/** The square that the picture of a fighter fills, in art pixels. */
export interface Figure {
  x: number;
  y: number;
  size: number;
}

export type Outcome = 'hit' | 'miss' | 'blocked' | 'healed';

/** Everything that an animation has to know about the stage. */
export interface Scene {
  attacker: Figure;
  /** 1 when the attacker looks to the right, -1 to the left. */
  direction: 1 | -1;
  /** Where arrows, bolts and breath leave the attacker. */
  muzzle: Point;
  targets: (Figure & { outcome: Outcome })[];
}

/** One piece of an animation. Its share goes from 0 to 1 while it lasts, `ms` counts from its beginning. */
export type Part = (canvas: PixelCanvas, scene: Scene, share: number, ms: number) => void;

/** What the body does meanwhile: run up to the target, hold the bow out, raise the staff, or keep still. */
export type Stance = 'charge' | 'aim' | 'cast' | 'stay';

/** How a move looks. */
export interface Look {
  stance: Stance;
  /** From the beginning of the move until it lands, when the number rises and the health bar falls. */
  landsMs: number;
  /** From when to when each part is seen, in milliseconds, the rearmost first. */
  parts: [from: number, to: number, part: Part][];
  /** From where arrows and spells leave the figure, as shares of its picture: from its back and from its lower edge. */
  muzzle?: [forward: number, up: number];
  /** So heavy that the whole stage trembles when it lands. */
  isQuake?: boolean;
}
