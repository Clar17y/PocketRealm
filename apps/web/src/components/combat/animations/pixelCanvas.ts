/** Colours from the brightest to the darkest, as the canvas stores them. */
export type Ramp = readonly number[];

export interface Point {
  x: number;
  y: number;
}

/** Rows of letters, each letter a colour. Any other sign is see-through. */
export interface Sprite {
  rows: readonly string[];
  colours: Readonly<Record<string, number>>;
}

interface SpriteOptions {
  /** In radians. A sprite that flies to the left is mirrored, never upside down. */
  angle?: number;
  isMirrored?: boolean;
  density?: number;
}

/** Reads 'ffcc00'. A canvas stores a pixel as alpha, blue, green, red. */
function colour(hex: string): number {
  const value = parseInt(hex, 16);
  return (0xff000000 | ((value & 0xff) << 16) | (value & 0xff00) | (value >> 16)) >>> 0;
}

export function ramp(hexes: string): Ramp {
  return hexes.split(' ').map(colour);
}

export function pick(from: Ramp, share: number): number {
  return from[Math.max(0, Math.min(from.length - 1, Math.floor(share * from.length)))];
}

/** Looks like chance, but is the same every time: a picture must not flicker between two frames. */
export function chance(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const CHANCES = Array.from({ length: 256 }, (_, seed) => chance(seed));

function soften(share: number): number {
  return share * share * (3 - 2 * share);
}

/** Chance without jumps, for what billows: fire and smoke. */
export function noise(x: number, y: number): number {
  const column = Math.floor(x);
  const row = Math.floor(y);
  const across = soften(x - column);
  const corner = (right: number, down: number) => CHANCES[((column + right) * 57 + (row + down) * 131) & 255];
  const upper = corner(0, 0) + (corner(1, 0) - corner(0, 0)) * across;
  const lower = corner(0, 1) + (corner(1, 1) - corner(0, 1)) * across;
  return upper + (lower - upper) * soften(y - row);
}

/** Lets a shape fade the way pixel art does: fewer and fewer pixels instead of paler ones. */
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** A grid of art pixels. The stage shows each of them as large as one of the hero's. */
export class PixelCanvas {
  readonly bytes: Uint8ClampedArray<ArrayBuffer>;
  private readonly pixels: Uint32Array;

  constructor(readonly width: number, readonly height: number) {
    this.bytes = new Uint8ClampedArray(width * height * 4);
    this.pixels = new Uint32Array(this.bytes.buffer);
  }

  clear(): void {
    this.pixels.fill(0);
  }

  /** Colours one pixel. Of a shape with a density of 0.5, every other pixel is left out. */
  dot(x: number, y: number, paint: number, density = 1): void {
    const column = Math.round(x);
    const row = Math.round(y);
    if (column < 0 || row < 0 || column >= this.width || row >= this.height) return;
    if (density < 1 && DITHER[(row & 3) * 4 + (column & 3)] >= density * 16) return;
    this.pixels[row * this.width + column] = paint;
  }

  /** Asks for the colour of every pixel around a place. */
  paint({ x, y }: Point, reach: number, paintOf: (dx: number, dy: number) => number | undefined, density = 1): void {
    const left = Math.round(x);
    const top = Math.round(y);
    const size = Math.ceil(reach);
    for (let dy = -size; dy <= size; dy++) {
      for (let dx = -size; dx <= size; dx++) {
        const paint = paintOf(dx, dy);
        if (paint !== undefined) this.dot(left + dx, top + dy, paint, density);
      }
    }
  }

  disc(at: Point, radius: number, paint: number, density = 1): void {
    const limit = (radius + 0.25) ** 2;
    this.paint(at, radius, (dx, dy) => (dx * dx + dy * dy <= limit ? paint : undefined), density);
  }

  /** A circle, or flat on the ground with a squash below 1. */
  ring(at: Point, radius: number, width: number, colours: Ramp, density = 1, squash = 1): void {
    this.paint(at, radius, (dx, dy) => {
      const depth = radius - Math.hypot(dx, dy / squash);
      return depth >= -0.5 && depth < width ? pick(colours, (depth + 0.5) / (width + 0.5)) : undefined;
    }, density);
  }

  line(from: Point, to: Point, paint: number, density = 1): void {
    const steps = Math.max(1, Math.round(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))));
    for (let step = 0; step <= steps; step++) {
      const share = step / steps;
      this.dot(from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share, paint, density);
    }
  }

  /** A line that is thickest at `peak` and pointed at both ends, with the brightest colour in the middle. */
  streak(from: Point, to: Point, width: number, colours: Ramp, peak = 0.5, density = 1): void {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < 1) return;
    const across = { x: -(to.y - from.y) / length, y: (to.x - from.x) / length };
    const steps = Math.ceil(length * 1.5);
    for (let step = 0; step <= steps; step++) {
      const share = step / steps;
      const half = (width / 2) * (share < peak ? share / peak : (1 - share) / (1 - peak));
      for (let side = -half; side <= half; side += 0.5) {
        this.dot(
          from.x + (to.x - from.x) * share + across.x * side,
          from.y + (to.y - from.y) * share + across.y * side,
          pick(colours, half < 0.5 ? 0 : Math.abs(side) / (half + 0.5)),
          density,
        );
      }
    }
  }

  /** Puts the middle of a sprite on a place. */
  sprite({ rows, colours }: Sprite, at: Point, { angle = 0, isMirrored = false, density = 1 }: SpriteOptions = {}): void {
    const width = rows[0].length;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const upright = cos < -0.01 ? -1 : 1;
    const way = isMirrored ? -1 : 1;
    this.paint(at, Math.hypot(width, rows.length) / 2 + 1, (dx, dy) => {
      const column = Math.round(way * (dx * cos + dy * sin) + (width - 1) / 2);
      const row = Math.round(upright * (dy * cos - dx * sin) + (rows.length - 1) / 2);
      return colours[rows[row]?.[column]];
    }, density);
  }
}
