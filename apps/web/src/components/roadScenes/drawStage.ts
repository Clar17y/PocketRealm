import { chance, noise, pick } from '../combat/animations/pixelCanvas';
import type { PixelCanvas, Point, Ramp } from '../combat/animations/pixelCanvas';
import type { Actor, Picture, Pictures, Stage, View } from './roadScenes.types';
import { poseOf } from './pictures';
import type { ZoneLook } from './zoneLooks.constants';

/** The stage in art pixels. In the window of a large screen each of them is two pixels wide. */
export const STAGE = { width: 223, height: 102 };
/** Where everybody stands, from the upper edge. The ground begins a little behind them. */
export const GROUND = 90;
const EDGE = GROUND - 7;

const BREATH_MS = 1700;
/** Somebody's chest and head, as a share of their height. Only they move while breathing. */
const CHEST = 0.55;

/** Looks at a moment of the scene. */
export function viewOf(stage: Stage, pictures: Pictures): View {
  const placeOf = (name: string): Point => {
    const { x, y, heldBy } = stage.actors[name];
    if (!heldBy) return { x: x - stage.camera, y: GROUND - y };
    const holder = placeOf(heldBy.name);
    return { x: holder.x + heldBy.x * stage.actors[heldBy.name].looks, y: holder.y - heldBy.y };
  };
  const heightOf = (name: string): number => {
    const actor = stage.actors[name];
    const picture = poseOf(pictures, actor);
    return (picture ? picture.foot.y - topRow(picture) : 24) * actor.scale;
  };
  return {
    stage,
    pictures,
    placeOf,
    figureOf: (name) => {
      const { x, y } = placeOf(name);
      // A figure of the fight screen stands a little above the lower edge of its picture.
      const size = Math.max(20, heightOf(name) * 1.1);
      return { x: x - size / 2, y: y - size * 0.95, size };
    },
    middleOf: (name) => {
      const { x, y } = placeOf(name);
      return { x, y: y - heightOf(name) / 2 };
    },
    topOf: (name) => {
      const { x, y } = placeOf(name);
      return { x, y: y - heightOf(name) };
    },
  };
}

const TOPS = new WeakMap<Picture, number>();

/** The first row that is not empty: a weapon may reach above the head, but the strips of the hero begin higher still. */
function topRow(picture: Picture): number {
  let top = TOPS.get(picture);
  if (top === undefined) {
    const first = picture.pixels.findIndex((pixel, index) => (
      pixel !== 0 && Math.abs((index % picture.width) - picture.foot.x) < 8
    ));
    top = Math.max(0, Math.floor(first / picture.width));
    TOPS.set(picture, top);
  }
  return top;
}

function brightness(pixel: number): number {
  return ((pixel & 255) * 0.3 + ((pixel >> 8) & 255) * 0.59 + ((pixel >> 16) & 255) * 0.11) / 256;
}

function drawActor(canvas: PixelCanvas, picture: Picture, actor: Actor, at: Point, isSinking: boolean): void {
  const { width, height, pixels, foot } = picture;
  const { scale, density, tint, cut = Infinity } = actor;
  const flip = actor.looks === picture.looks ? 1 : -1;
  const turn = (actor.angle / 180) * Math.PI;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  // It turns around its middle.
  const middle = Math.floor(foot.y - height / 2);
  const chest = foot.y - height * (1 - CHEST);
  const left = Math.round(at.x);
  const top = Math.round(at.y - (foot.y - middle) * scale);
  const wide = Math.max(foot.x, width - foot.x) * scale;
  const high = Math.max(middle, height - middle) * scale;
  const [reachX, reachY] = actor.angle ? [Math.hypot(wide, high), Math.hypot(wide, high)] : [wide, high];

  for (let dy = -Math.ceil(reachY); dy <= reachY; dy++) {
    if (top + dy > GROUND + cut) break;
    for (let dx = -Math.ceil(reachX); dx <= reachX; dx++) {
      const column = Math.round(foot.x + (flip * (dx * cos + dy * sin)) / scale);
      let row = Math.round(middle + (dy * cos - dx * sin) / scale);
      if (isSinking && row <= chest) row -= 1;
      if (column < 0 || row < 0 || column >= width || row >= height) continue;
      const pixel = pixels[row * width + column];
      if (pixel) canvas.dot(left + dx, top + dy, tint ? pick(tint, 1 - brightness(pixel)) : pixel, density);
    }
  }
}

/** A darker patch below everybody, smaller for who is in the air. */
function drawShadow(canvas: PixelCanvas, { width, foot }: Picture, { scale }: Actor, at: Point, ground: Ramp): void {
  const air = Math.max(0, GROUND - at.y);
  const half = Math.min(width, foot.x * 2) * 0.3 * scale * Math.max(0.3, 1 - air / 90);
  for (let dy = -1; dy <= 2; dy++) {
    const reach = half * Math.sqrt(1 - ((dy - 0.5) / 2.2) ** 2);
    for (let dx = -reach; dx <= reach; dx++) canvas.dot(at.x + dx, GROUND + dy, ground[3], 0.75);
  }
}

function isBetween(x: number, range: { from: number; to: number } | undefined): boolean {
  return range !== undefined && x >= range.from && x < range.to;
}

function drawGround(canvas: PixelCanvas, { camera, gap, water }: Stage, { ground, grass }: ZoneLook): void {
  for (let column = 0; column < canvas.width; column++) {
    const x = column + Math.round(camera);
    if (isBetween(x, gap)) {
      const rim = Math.min(x - gap!.from, gap!.to - 1 - x);
      for (let y = EDGE + 2; y < canvas.height; y++) canvas.dot(column, y, rim < 2 + chance(y) * 2 ? ground[3] : 0xff0a0608);
      continue;
    }
    const edge = EDGE + Math.round(noise(x / 11, 3) * 3);
    for (let y = edge; y < canvas.height; y++) {
      const depth = (y - edge) / (canvas.height - edge);
      // Short dashes, as pixel art shows soil.
      const dash = chance(Math.floor((x + y * 2) / 3) * 13 + y * 17);
      const shade = depth * 3 + noise(x / 9, y / 3) * 0.7 - 0.2 + (dash > 0.93 ? 1 : dash < 0.06 ? -1 : 0);
      canvas.dot(column, y, y === edge ? ground[0] : ground[Math.max(0, Math.min(3, Math.round(shade)))]);
    }
    if (grass && !isBetween(x, water)) {
      const tall = Math.round(chance(x * 1.7) * 2.6 + (noise(x / 6, 9) - 0.3) * 4);
      for (let row = 1; row <= tall; row++) canvas.dot(column, edge - row, grass[row === tall ? 0 : row > 1 ? 1 : 2]);
    }
  }
}

/** Tufts or stones along the lower edge, in front of everybody. */
function drawForeground(canvas: PixelCanvas, { camera, water, gap }: Stage, { ground, grass }: ZoneLook): void {
  const cell = 19;
  const first = Math.floor(camera / cell) - 1;
  for (let index = first; index * cell < camera + canvas.width + cell; index++) {
    const x = index * cell + chance(index) * cell;
    if (chance(index + 77) < 0.35 || isBetween(x, water) || isBetween(x, gap)) continue;
    const foot = { x: x - camera, y: canvas.height - 1 };
    if (grass) {
      for (let blade = -3; blade <= 3; blade++) {
        const tall = 7 - Math.abs(blade) + chance(index * 7 + blade) * 3;
        for (let row = 0; row < tall; row++) {
          canvas.dot(foot.x + blade * 1.5 + blade * (row / tall) * 1.2, foot.y - row, grass[row > tall - 2 ? 0 : row > tall / 2 ? 1 : 2]);
        }
      }
    } else {
      const wide = 3 + chance(index * 5) * 4;
      canvas.paint({ x: foot.x, y: foot.y }, wide, (dx, dy) => {
        const size = Math.hypot(dx, dy * 1.5) / wide;
        if (size > 1 || dy > 0) return undefined;
        return size > 0.8 ? ground[3] : dy < -wide * 0.35 ? ground[0] : ground[1];
      });
    }
  }
}

function drawWater(canvas: PixelCanvas, { camera, water }: Stage, { water: colours }: ZoneLook, ms: number): void {
  if (!water) return;
  for (let column = 0; column < canvas.width; column++) {
    const x = column + Math.round(camera);
    if (!isBetween(x, water)) continue;
    // Towards the bank it lies a little lower.
    const bank = Math.min(3, Math.floor(Math.min(x - water.from, water.to - 1 - x) / 2));
    const surface = EDGE + 4 - bank + Math.round(Math.sin(x / 8 + ms / 500) * 0.7);
    for (let y = surface; y < canvas.height; y++) {
      const glint = noise(x / 7 + ms / 1100, y * 1.9 - ms / 1700);
      const depth = (y - surface) / (canvas.height - surface);
      canvas.dot(column, y, y === surface ? colours[0] : glint > 0.78 ? colours[1] : colours[depth > 0.55 ? 3 : 2]);
    }
  }
}

/** Where somebody stands in the water, it makes rings. */
function drawRipples(canvas: PixelCanvas, { width, foot }: Picture, { cut = 0 }: Actor, at: Point, [light]: Ramp, ms: number): void {
  const half = Math.min(width, foot.x * 2) * 0.3;
  for (let ring = 0; ring < 2; ring++) {
    const reach = half + ring * 4 + ((ms / 200) % 4);
    for (let dx = -reach; dx <= reach; dx++) {
      if (Math.abs(dx) > reach * 0.45) canvas.dot(at.x + dx, GROUND + cut + 1 + ring, light, 0.6);
    }
  }
}

function drawAir(canvas: PixelCanvas, camera: number, { air }: ZoneLook, ms: number): void {
  const [right, down] = air.drift;
  const around = (value: number, size: number) => ((value % size) + size) % size;
  for (let index = 0; index < air.count; index++) {
    const pace = 0.6 + chance(index + 9) * 0.8;
    const sway = Math.sin(ms / 900 + index * 2) * 3;
    const x = around(chance(index) * canvas.width + (right * pace * ms) / 1000 + sway - camera * 0.7, canvas.width);
    const y = around(chance(index + 30) * EDGE + (down * pace * ms) / 1000, EDGE);
    const light = air.isBlinking ? 0.5 + 0.5 * Math.sin(ms / 450 + index * 1.9) : 1;
    if (light < 0.25) continue;
    const paint = air.colours[index % air.colours.length];
    canvas.dot(x, y, paint);
    if (index % 4 === 0 && light > 0.6) canvas.dot(x + 1, y, paint);
  }
}

/** Draws one moment of a scene. `ms` counts from its beginning, for everything that never rests. */
export function drawStage(canvas: PixelCanvas, view: View, look: ZoneLook, ms: number): void {
  const { stage, pictures } = view;
  canvas.clear();
  drawGround(canvas, stage, look);
  drawWater(canvas, stage, look, ms);
  for (const draw of stage.behind) draw(canvas, view);

  const everybody = Object.entries(stage.actors)
    .filter(([, { density }]) => density > 0)
    .sort(([, one], [, other]) => one.layer - other.layer);
  for (const [index, [name, actor]] of everybody.entries()) {
    const picture = poseOf(pictures, actor);
    if (!picture) continue;
    const at = view.placeOf(name);
    const isInWater = actor.cut !== undefined && isBetween(at.x + stage.camera, stage.water);
    if (!actor.heldBy && actor.cut === undefined && actor.density === 1 && actor.hasShadow) {
      drawShadow(canvas, picture, actor, at, look.ground);
    }
    const breath = (ms / BREATH_MS + index * 0.37) % 1;
    drawActor(canvas, picture, actor, at, actor.isBreathing && breath > 0.5);
    stage.on[name]?.(canvas, view);
    if (isInWater) drawRipples(canvas, picture, actor, at, look.water, ms);
  }

  drawForeground(canvas, stage, look);
  drawAir(canvas, stage.camera, look, ms);
  for (const draw of stage.inFront) draw(canvas, view);
}
