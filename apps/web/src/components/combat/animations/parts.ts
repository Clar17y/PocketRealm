import type { Figure, Part, Scene } from './animations.types';
import { chance, noise, pick } from './pixelCanvas';
import type { PixelCanvas, Point, Ramp, Sprite } from './pixelCanvas';
import { COLOURS } from './sprites.constants';

/** Whom a part is drawn on: the attacker, those who were hit, those who blocked, or everybody who was aimed at. */
type Where = 'self' | 'hits' | 'blocks' | 'targets';

/** Draws what flies. The tick changes about twenty times a second, for flames that flicker. */
type Flyer = (canvas: PixelCanvas, at: Point, angle: number, tick: number) => void;

const TURN = Math.PI * 2;
const TICK_MS = 50;
/** The middle of a body and the ground under it, from the lower edge of its picture. */
const MIDDLE = 0.42;
const GROUND = 0.05;
/** Circles on the ground are seen from the side. */
const FLAT = 0.3;
/** How steeply an arrow can lie on the string, up or down. */
const MAX_TILT = 0.9;
/** How far a missed shot flies past. */
const MISSED_BY = 44;

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function easeOut(share: number): number {
  return 1 - (1 - clamp(share)) ** 2;
}

/** 1 at first, and from a moment on fewer and fewer pixels. */
function fading(share: number, from = 0.6): number {
  return share < from ? 1 : (1 - share) / (1 - from);
}

/** The share of the one at `index`, when several come one after the other. Below 0 or above 1 it is not there. */
function turnOf(index: number, count: number, share: number): number {
  return count === 1 ? share : (share - (index / count) * 0.5) / 0.5;
}

function between(from: Point, to: Point, share: number): Point {
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

function away(from: Point, angle: number, distance: number): Point {
  return { x: from.x + Math.cos(angle) * distance, y: from.y + Math.sin(angle) * distance };
}

function angleTo(from: Point, to: Point): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** From -0.5 to 0.5, evenly spread and never in order. */
function scatter(index: number): number {
  return ((index * 0.618 + 0.3) % 1) - 0.5;
}

/** A place on a figure, from its left and from its lower edge. Without one, the middle of its body. */
export function spot({ x, y, size }: Figure, across = 0.5, up = MIDDLE): Point {
  return { x: x + size * across, y: y + size * (1 - up) };
}

function figuresAt({ attacker, targets }: Scene, where: Where): Figure[] {
  if (where === 'self') return [attacker];
  if (where === 'targets') return targets;
  return targets.filter(({ outcome }) => outcome === (where === 'hits' ? 'hit' : 'blocked'));
}

/** Draws the same on every figure it is meant for. */
function on(
  where: Where,
  draw: (canvas: PixelCanvas, figure: Figure, share: number, direction: number, ms: number) => void,
): Part {
  return (canvas, scene, share, ms) => {
    for (const figure of figuresAt(scene, where)) draw(canvas, figure, share, scene.direction, ms);
  };
}

interface SwingOptions {
  width?: number;
  radius?: number;
  /** In degrees: -90 is above, 0 in front, 90 below. */
  arc?: [from: number, to: number];
  squash?: number;
  where?: Where;
}

/** The trace of a blade: an arc that runs ahead of its own end. */
export function swing(
  colours: Ramp,
  { width = 7, radius = 27, arc: [from, to] = [-120, 50], squash = 1, where = 'targets' }: SwingOptions = {},
): Part {
  const way = Math.sign(to - from);
  const length = Math.abs(to - from);
  return on(where, (canvas, figure, share, direction) => {
    const head = length * easeOut(share / 0.5);
    const tail = length * clamp((share - 0.25) / 0.75) ** 1.4;
    const middle = spot(figure);
    const centre = where === 'self' ? middle : { x: middle.x - direction * radius * 0.75, y: middle.y };
    canvas.paint(centre, radius, (dx, dy) => {
      const angle = (Math.atan2(dy / squash, dx * direction) * 360) / TURN;
      const turned = (((angle - from) * way) % 360 + 360) % 360;
      if (turned < tail || turned > head) return undefined;
      const depth = radius - Math.hypot(dx, dy / squash);
      const thickness = width * Math.sin(Math.PI * ((turned - tail) / (head - tail)) ** 1.5);
      return depth >= 0 && depth <= thickness ? pick(colours, depth / (thickness + 1)) : undefined;
    }, fading(share, 0.5));
  });
}

/** A straight thrust through the target. A blade comes from the side, an arrow goes on in its direction. */
export function stab(colours: Ramp, width = 6, length = 44, isArrow = false): Part {
  return (canvas, { muzzle, direction, targets }, share) => {
    for (const target of targets) {
      const middle = spot(target);
      const angle = isArrow ? angleTo(muzzle, middle) : Math.atan2(3, direction * length);
      const end = away(middle, angle, target.size * 0.25);
      const start = away(end, angle, -length);
      canvas.streak(
        between(start, end, clamp((share - 0.3) / 0.7)),
        between(start, end, easeOut(share / 0.4)),
        width, colours, 0.75, fading(share, 0.5),
      );
    }
  };
}

/** Parallel scratches. */
export function claws(colours: Ramp, count = 3, size = 34, width = 5): Part {
  return on('targets', (canvas, figure, share, direction) => {
    const middle = spot(figure);
    for (let index = 0; index < count; index++) {
      const own = clamp(share * 1.25 - index * 0.08);
      const x = middle.x + (index - (count - 1) / 2) * 9;
      const start = { x: x + (direction * size) / 4, y: middle.y - size / 2 };
      const end = { x: x - (direction * size) / 4, y: middle.y + size / 2 };
      canvas.streak(
        between(start, end, clamp((own - 0.4) / 0.6)), between(start, end, easeOut(own / 0.4)),
        width, colours, 0.6, fading(own, 0.6),
      );
    }
  });
}

/** Two rows of teeth that snap shut. */
export function jaws(colours: Ramp, size = 28): Part {
  return on('targets', (canvas, figure, share) => {
    const middle = spot(figure);
    const gap = Math.round(size * 0.5 * (1 - easeOut(share / 0.4)));
    for (let dx = -size / 2; dx <= size / 2; dx++) {
      const curve = Math.sqrt(1 - (dx / (size / 2 + 1)) ** 2);
      const tooth = Math.round(((1 - Math.abs((((dx % 6) + 6) % 6) - 3) / 3) * 7 + 2) * curve);
      for (let row = -1; row <= tooth; row++) {
        const paint = colours[row === tooth ? 3 : row < 1 ? 2 : row < 4 ? 0 : 1];
        const root = 8 * curve + gap;
        canvas.dot(middle.x + dx, middle.y - root + row, paint, fading(share));
        canvas.dot(middle.x + dx + 3, middle.y + root - row, paint, fading(share));
      }
    }
  });
}

/** What a shot looks like while it flies. */
export function flying(sprite: Sprite): Flyer {
  return (canvas, at, angle) => canvas.sprite(sprite, at, { angle });
}

/** A ball of fire or magic, with the flames blown backwards. */
export function orb(colours: Ramp, radius = 4): Flyer {
  return (canvas, at, angle, tick) => {
    for (let index = 9; index > 0; index--) {
      const back = index / 9;
      const aside = (chance(index * 3 + tick * 17) - 0.5) * radius * 1.8 * back;
      const place = away(away(at, angle + Math.PI, back * radius * 3), angle + Math.PI / 2, aside);
      canvas.disc(place, radius * (1 - back * 0.8), pick(colours, 0.35 + back * 0.6));
    }
    canvas.disc(at, radius, colours[2]);
    canvas.disc(at, radius * 0.72, colours[1]);
    canvas.disc(away(at, angle, radius * 0.2), radius * 0.4, colours[0]);
  };
}

/** Several things that fly as one: a burning stone. */
export function together(...flyers: Flyer[]): Flyer {
  return (...what) => flyers.forEach((flyer) => flyer(...what));
}

interface ShotOptions {
  trail?: Ramp;
  trailWidth?: number;
  /** How far beside the middle of the target it lands, for several shots at once. */
  aside?: number;
  /** How high on the target it lands. */
  up?: number;
}

/** Something flies from the attacker to every target, and past those it misses. */
export function shot(flyer: Flyer, { trail, trailWidth = 3, aside = 0, up = MIDDLE }: ShotOptions = {}): Part {
  return (canvas, { muzzle, direction, targets }, share, ms) => {
    for (const target of targets) {
      const aim = spot(target, 0.5, up);
      const end = target.outcome === 'miss'
        ? { x: aim.x + direction * MISSED_BY, y: aim.y + aside - 14 }
        : { x: aim.x, y: aim.y + aside };
      const at = between(muzzle, end, share);
      if (trail) canvas.streak(between(muzzle, end, Math.max(0, share - 0.5)), at, trailWidth, trail, 0.9, 0.8);
      flyer(canvas, at, angleTo(muzzle, end), Math.floor(ms / TICK_MS));
    }
  };
}

/** An arrow on the string, drawn back. A target above the archer doesn't turn it out of the bow. */
export function nocked(sprite: Sprite): Part {
  return (canvas, { muzzle, direction, targets: [target] }, share) => {
    const aim = target ? spot(target) : muzzle;
    const steepness = Math.atan2(aim.y - muzzle.y, Math.abs(aim.x - muzzle.x));
    const tilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, steepness));
    const angle = direction === 1 ? tilt : Math.PI - tilt;
    canvas.sprite(sprite, away(muzzle, angle, -5 - 5 * easeOut(share)), { angle });
  };
}

/** An arrow that has hit: only its rear is seen, and it quivers. */
export function stuck(sprite: Sprite, { aside = 0, up = MIDDLE }: ShotOptions = {}): Part {
  const rear: Sprite = { ...sprite, rows: sprite.rows.map((row) => row.slice(0, -5)) };
  return (canvas, scene, share) => {
    for (const target of figuresAt(scene, 'hits')) {
      const aim = spot(target, 0.5, up);
      const at = { x: aim.x, y: aim.y + aside };
      const angle = angleTo(scene.muzzle, at);
      const quiver = Math.sin(share * 30) * 0.16 * (1 - share) ** 2;
      canvas.sprite(rear, away(at, angle + Math.PI, 6), { angle: angle + quiver, density: fading(share, 0.75) });
    }
  };
}

interface RainOptions {
  count?: number;
  /** In degrees: 90 falls straight down. */
  angle?: number;
  spread?: number;
  /** How far above its end it starts. */
  height?: number;
  up?: number;
  trail?: Ramp;
}

/** Things that fall on every target: arrows, a meteor, ice. */
export function rain(
  flyer: Flyer,
  { count = 5, angle = 70, spread = 0.7, height = 90, up = 0.12, trail }: RainOptions = {},
): Part {
  return on('targets', (canvas, figure, share, direction, ms) => {
    const slope = (angle / 360) * TURN;
    const way = direction === 1 ? slope : Math.PI - slope;
    for (let index = 0; index < count; index++) {
      const own = turnOf(index, count, share);
      if (own < 0 || own > 1) continue;
      const end = spot(figure, 0.5 + (count === 1 ? 0 : scatter(index) * spread), up);
      const at = away(end, way + Math.PI, height * (1 - own));
      if (trail) canvas.streak(away(at, way + Math.PI, 22), at, 3, trail, 0.9, 0.8);
      flyer(canvas, at, way, Math.floor(ms / TICK_MS));
    }
  });
}

/** A star of rays where something hits. */
export function burst(colours: Ramp, size = 12, { where = 'hits' as Where, across = 0.5, up = MIDDLE } = {}): Part {
  return on(where, (canvas, figure, share, direction) => {
    const middle = spot(figure, 0.5 + (across - 0.5) * direction, up);
    const reach = size * (0.5 + 0.5 * easeOut(share / 0.6));
    if (share < 0.4) canvas.disc(middle, size * 0.4 * (1 - share), colours[0]);
    for (let ray = 0; ray < 8; ray++) {
      const angle = (ray / 8) * TURN + 0.25;
      canvas.streak(
        away(middle, angle, reach * clamp(share * 1.1)), away(middle, angle, reach * (ray % 2 ? 0.7 : 1.15)),
        size > 12 ? 4 : 3, colours, 0.35, fading(share),
      );
    }
  });
}

/** Little pieces that fly off. */
export function sparks(
  colours: Ramp, count = 12, reach = 18, { gravity = 14, where = 'hits' as Where, up = MIDDLE } = {},
): Part {
  return on(where, (canvas, figure, share) => {
    const middle = spot(figure, 0.5, up);
    for (let index = 0; index < count; index++) {
      const at = away(middle, chance(index) * TURN, reach * (0.35 + 0.65 * chance(index + 40)) * easeOut(share));
      const size = share < 0.45 && index % 2 ? 1 : 0;
      for (let dx = 0; dx <= size; dx++) {
        for (let dy = 0; dy <= size; dy++) {
          canvas.dot(at.x + dx, at.y + dy + gravity * share ** 2, pick(colours, share * 0.9), fading(share, 0.75));
        }
      }
    }
  });
}

/** Stones, drops or splinters that jump up and fall down again. */
export function debris(
  sprites: readonly Sprite[], count = 5, reach = 22, { where = 'hits' as Where, up = 0.12, height = 20 } = {},
): Part {
  return on(where, (canvas, figure, share) => {
    for (let index = 0; index < count; index++) {
      const own = clamp(share * 1.25 - chance(index + 21) * 0.25);
      if (own <= 0) continue;
      const aside = scatter(index) * 2 * reach;
      const start = spot(figure, 0.5, up + 0.16 * (chance(index + 31) - 0.5));
      const jump = height * (0.5 + chance(index + 7)) * 4 * own * (0.85 - own);
      canvas.sprite(
        sprites[index % sprites.length],
        { x: start.x + aside * (0.25 + 0.75 * own), y: start.y - jump },
        { density: fading(own, 0.75) },
      );
    }
  });
}

interface CloudOptions {
  where?: Where;
  /** Where its middle is, from the lower edge of the figure. */
  up?: number;
  /** How far it rises, or sinks when negative. */
  drift?: number;
  squash?: number;
}

/** A billowing cloud that breaks up: an explosion, dust, a curse. */
export function cloud(
  colours: Ramp, radius = 16, { where = 'hits', up = MIDDLE, drift = 4, squash = 1 }: CloudOptions = {},
): Part {
  return on(where, (canvas, figure, share, _, ms) => {
    const middle = spot(figure, 0.5, up);
    const size = radius * (0.5 + 0.5 * easeOut(share * 1.6));
    const holes = clamp((share - 0.35) / 0.65) * 0.9;
    canvas.paint({ x: middle.x, y: middle.y - drift * share }, size, (dx, dy) => {
      const x = dx + figure.x;
      const y = dy + ms / 30;
      const lumps = noise(x / 7, y / 7) * 0.6 + noise(x / 3 + 50, y / 3) * 0.4;
      const body = 1.3 - (Math.hypot(dx, dy / squash) / size) ** 1.5 - lumps * 0.85 - holes;
      if (body < 0) return undefined;
      if (body < 0.08) return colours[colours.length - 1];
      // Light from above, and every cloud cools down.
      return pick(colours, share * 0.8 + lumps * 0.55 + (dy / size) * 0.3 - 0.25);
    });
  });
}

/** Dust that an impact raises from the ground. */
export function dust(radius = 24, where: Where = 'hits'): Part {
  return cloud(COLOURS.smoke.slice(1), radius, { where, up: 0.08, drift: 5, squash: 0.45 });
}

/** Tongues of fire from the ground up. Around the attacker they leave the middle free, so that the figure is seen. */
export function flames(colours: Ramp, height = 26, where: Where = 'hits'): Part {
  return on(where, (canvas, figure, share, _, ms) => {
    const ground = spot(figure, 0.5, GROUND - 0.02);
    const strength = Math.min(1, share * 6) * fading(share, 0.65);
    const half = figure.size * (where === 'self' ? 0.46 : 0.36);
    canvas.paint(ground, Math.max(half, height), (dx, dy) => {
      if (dy > 2 || Math.abs(dx) > half) return undefined;
      const high = -dy / height;
      const flicker = noise(dx / 3.5 + 40, (dy + ms / 7) / 7) * 0.6 + noise(dx / 2 + 90, (dy + ms / 5) / 3.5) * 0.4;
      const side = Math.abs(dx) / half;
      const shape = where === 'self' ? 1 - ((side - 0.66) / 0.44) ** 2 : 1 - side ** 2;
      const heat = shape * strength * 0.95 - high * 0.45 - flicker * (0.55 + high * 0.5);
      return heat > 0 ? pick(colours, 0.95 - heat * 1.25) : undefined;
    });
  });
}

interface RingOptions {
  where?: Where;
  across?: number;
  up?: number;
  width?: number;
  squash?: number;
  /** How many follow each other. */
  count?: number;
  /** How far they rise, as a share of the figure. */
  rise?: number;
}

/** Rings that grow, or close in when `to` is smaller than `from`. */
export function rings(
  colours: Ramp, from: number, to: number,
  { where = 'self', across = 0.5, up = MIDDLE, width = 2, squash = 1, count = 1, rise = 0 }: RingOptions = {},
): Part {
  return on(where, (canvas, figure, share, direction) => {
    for (let index = 0; index < count; index++) {
      const own = turnOf(index, count, share);
      if (own < 0 || own > 1) continue;
      const at = spot(figure, 0.5 + (across - 0.5) * direction, up + rise * own);
      canvas.ring(at, from + (to - from) * easeOut(own), width, colours, fading(own, 0.5), squash);
    }
  });
}

/** Rings on the ground. */
export function ripples(colours: Ramp, from: number, to: number, options: RingOptions = {}): Part {
  return rings(colours, from, to, { where: 'hits', up: GROUND, squash: FLAT, width: 4, ...options });
}

/** Rings of light that run up a figure: something makes it stronger. */
export function aura(colours: Ramp, where: Where = 'self'): Part {
  return rings(colours, 20, 17, { where, up: GROUND, squash: FLAT, width: 3, count: 4, rise: 0.8 });
}

/** Points that grow out of the ground: rock or ice. */
export function spikes(colours: Ramp, count = 5, height = 30, width = 9): Part {
  return on('hits', (canvas, figure, share) => {
    const ground = spot(figure, 0.5, GROUND - 0.02);
    const grown = share < 0.75 ? easeOut(share / 0.2) : 1 - (share - 0.75) / 0.25;
    // The outer ones stand in front of those in the middle.
    const places = Array.from({ length: count }, (_, index) => index - (count - 1) / 2)
      .sort((one, other) => Math.abs(one) - Math.abs(other));
    for (const place of places) {
      const tall = height * (1 - Math.abs(place) / count) * (0.75 + 0.5 * chance(place + 9)) * grown;
      for (let row = 0; row < tall; row++) {
        const half = (width / 2) * (1 - row / tall) + (row % 5 === 0 ? 0.5 : 0);
        const middle = ground.x + place * width * 0.8 + row * place * 0.16;
        for (let dx = Math.floor(-half - 1); dx <= half + 1; dx++) {
          const shade = Math.abs(dx) > half ? colours.length - 1 : dx < -half * 0.3 ? 0 : dx < half * 0.3 ? 1 : 2;
          canvas.dot(middle + dx, ground.y - row, colours[shade]);
        }
      }
    }
  });
}

/** Thick roots that wind around the target. */
export function roots(colours: Ramp): Part {
  return on('hits', (canvas, figure, share) => {
    const ground = spot(figure, 0.5, GROUND - 0.02);
    const tall = easeOut(share / 0.35) * figure.size * 0.55;
    const density = fading(share, 0.75);
    for (let root = -1.5; root <= 1.5; root++) {
      for (const isOutline of [true, false]) {
        for (let row = 0; row < tall; row++) {
          const x = ground.x + root * 9 * (1 - row / 90) + Math.sin(row / 5 + root * 2) * 4;
          const thick = 2.6 * (1 - row / (tall + 6));
          if (isOutline) canvas.disc({ x, y: ground.y - row }, thick + 0.8, colours[3], density);
          else canvas.disc({ x: x - 0.5, y: ground.y - row }, thick - 0.6, colours[row % 7 < 2 ? 0 : 1], density);
        }
      }
    }
  });
}

/** Small signs that rise around a figure: crosses, leaves, bubbles. */
export function rising(sprite: Sprite, count = 6, where: Where = 'self'): Part {
  return on(where, (canvas, figure, share) => {
    for (let index = 0; index < count; index++) {
      const own = turnOf(index, count, share);
      if (own < 0 || own > 1) continue;
      const at = spot(figure, 0.5 + scatter(index) * 0.8, 0.12 + 0.15 * chance(index) + own * 0.65);
      canvas.sprite(sprite, { x: at.x + Math.sin(own * 6 + index) * 1.5, y: at.y }, { density: fading(own) });
    }
  });
}

interface StampOptions {
  where?: Where;
  /** In front of the figure is 1, behind it 0. */
  across?: number;
  up?: number;
  /** In degrees, at the beginning and at the end. */
  turn?: [from: number, to: number];
  /** From where it comes, in art pixels: forward and down. */
  from?: [forward: number, down: number];
  isMirrored?: boolean;
}

/** One large sign that appears, stays for a moment and fades: a skull, a shield, an axe that comes down. */
export function stamp(
  sprite: Sprite,
  { where = 'hits', across = 0.5, up = 0.5, turn = [0, 0], from = [0, 6], isMirrored = false }: StampOptions = {},
): Part {
  return on(where, (canvas, figure, share, direction) => {
    const arrived = clamp(share / 0.35) ** 2;
    const place = spot(figure, 0.5 + (across - 0.5) * direction, up);
    canvas.sprite(
      sprite,
      { x: place.x + from[0] * direction * (1 - arrived), y: place.y + from[1] * (1 - arrived) },
      {
        angle: ((turn[0] + (turn[1] - turn[0]) * arrived) / 360) * TURN * direction,
        isMirrored: isMirrored !== (direction === -1),
        density: Math.min(share * 8, fading(share)),
      },
    );
  });
}

/** A ghostly building that grows out of the ground around a figure. */
export function building(sprite: Sprite): Part {
  return on('self', (canvas, figure, share) => {
    const rows = sprite.rows.slice(0, Math.ceil(sprite.rows.length * easeOut(share / 0.35)));
    if (rows.length === 0) return;
    const ground = spot(figure, 0.5, 0);
    canvas.sprite({ ...sprite, rows }, { x: ground.x, y: ground.y - rows.length / 2 }, { density: 0.7 * fading(share) });
  });
}

/** Sound or breath: arcs that run out of the mouth. */
export function waves(colours: Ramp, { reach = 46, count = 3, width = 3, across = 0.6, up = 0.7 } = {}): Part {
  return on('self', (canvas, figure, share, direction) => {
    const mouth = spot(figure, 0.5 + (across - 0.5) * direction, up);
    for (let index = 0; index < count; index++) {
      const own = turnOf(index, count, share);
      if (own < 0 || own > 1) continue;
      const radius = 8 + reach * own;
      canvas.paint(mouth, radius, (dx, dy) => {
        const depth = radius - Math.hypot(dx, dy);
        const isInFront = dx * direction > Math.abs(dy) * 1.2;
        return isInFront && depth >= 0 && depth < width ? pick(colours, depth / width) : undefined;
      }, fading(own, 0.45));
    }
  });
}

/** A barrier of light around a figure. */
export function dome(colours: Ramp, where: Where = 'self'): Part {
  return on(where, (canvas, figure, share) => {
    const middle = spot(figure, 0.5, 0.48);
    const radius = figure.size * 0.54 * (0.8 + 0.2 * easeOut(share / 0.25));
    const shine = ((share * 1.6) % 1) * radius * 4 - radius * 2;
    canvas.paint(middle, radius, (dx, dy) => {
      if (dx * dx + dy * dy > radius * radius) return undefined;
      const isShining = Math.abs(dx + dy - shine) < 5;
      return isShining || (dx + dy * 3) % 8 === 0 ? colours[isShining ? 0 : 2] : undefined;
    }, 0.5 * fading(share, 0.5));
    canvas.ring(middle, radius, 3, colours, fading(share, 0.5));
  });
}

/** Life that flows from the targets back to the attacker, in thin curved threads. */
export function stream(colours: Ramp, count = 9): Part {
  return (canvas, scene, share) => {
    const end = spot(scene.attacker);
    for (const target of figuresAt(scene, 'hits')) {
      const start = spot(target);
      for (let thread = 0; thread < count; thread++) {
        const bow = (chance(thread + 3) - 0.6) * 64;
        for (let link = 0; link < 16; link++) {
          const own = share * 1.7 - chance(thread) * 0.35 - link * 0.02;
          if (own < 0 || own > 1) continue;
          const at = between(start, end, own ** 1.3);
          const place = { x: at.x, y: at.y + Math.sin(own * Math.PI) * bow };
          if (link === 0) canvas.disc(place, 1.3, colours[0]);
          else canvas.disc(place, link < 7 ? 0.8 : 0, pick(colours, 0.25 + link / 20));
        }
      }
    }
  };
}

/** Lightning from the sky, or from the attacker. */
export function thunder(colours: Ramp, from: 'sky' | 'muzzle' = 'sky'): Part {
  return (canvas, { muzzle, targets }, share, ms) => {
    const tick = Math.floor(ms / 70);
    const density = fading(share, 0.5);
    for (const target of targets) {
      const isFromSky = from === 'sky';
      const end = spot(target, 0.5, isFromSky ? 0.1 : MIDDLE);
      const start = isFromSky ? { x: end.x + 10, y: Math.min(-4, end.y - 90) } : muzzle;
      const steps = 7;
      const corners = Array.from({ length: steps + 1 }, (_, step) => {
        const shake = step === steps || step === 0 ? 0 : (chance(step * 7 + tick * 31) - 0.5) * 22;
        const straight = between(start, end, step / steps);
        return isFromSky ? { x: straight.x + shake, y: straight.y } : { x: straight.x, y: straight.y + shake };
      });
      for (const [width, paint] of [[2.2, colours[3]], [1.4, colours[2]], [0, colours[0]]]) {
        for (let step = 1; step <= steps; step++) {
          const length = Math.ceil(Math.hypot(corners[step].x - corners[step - 1].x, corners[step].y - corners[step - 1].y));
          for (let link = 0; link <= length; link++) {
            canvas.disc(between(corners[step - 1], corners[step], link / length), width, paint, density);
          }
          if (step % 3 === 1) {
            const branch = away(corners[step], chance(step + tick) * 2 + 0.3, 14);
            canvas.streak(corners[step], branch, width + 1, [paint], 0.1, density);
          }
        }
      }
    }
  };
}

/** A whirling column of wind around a figure. */
export function tornado(colours: Ramp, where: Where = 'self', height = 54): Part {
  return on(where, (canvas, figure, share, _, ms) => {
    const ground = spot(figure, 0.5, GROUND);
    const levels = 8;
    for (let level = 0; level < levels; level++) {
      const radius = (9 + level * 3) * easeOut(share / 0.25);
      const at = { x: ground.x + Math.sin(ms / 55 + level * 0.8) * 2.5, y: ground.y - (level / levels) * height };
      canvas.paint(at, radius, (dx, dy) => {
        const depth = radius - Math.hypot(dx, dy / FLAT);
        if (depth < 0 || depth > 4) return undefined;
        const turned = (Math.atan2(dy / FLAT, dx) / TURN + ms / 160 + level * 0.21 + 2) % 1;
        return turned < 0.62 ? pick(colours, turned / 0.62) : undefined;
      }, fading(share, 0.7));
    }
  });
}

/** A target ring with a cross in it that closes in. */
export function crosshair(colours: Ramp): Part {
  return on('targets', (canvas, figure, share) => {
    const middle = spot(figure);
    const radius = 12 + 16 * (1 - easeOut(share / 0.45));
    const density = fading(share, 0.75);
    canvas.ring(middle, radius, 2, colours.slice(1), density);
    for (let side = 0; side < 4; side++) {
      const angle = (side / 4) * TURN;
      canvas.streak(away(middle, angle, radius * 0.45), away(middle, angle, radius + 6), 3, colours, 0.5, density);
    }
    if (share > 0.45) canvas.disc(middle, 1.2, colours[0], density);
  });
}

/** A spider's web that spreads over the target. */
export function web(colours: Ramp): Part {
  return on('hits', (canvas, figure, share) => {
    const middle = spot(figure);
    const radius = figure.size * 0.42 * easeOut(share / 0.3);
    const density = fading(share, 0.65);
    const corner = (spoke: number, size: number) => (
      away(middle, (spoke / 8) * TURN + 0.2, size * (spoke % 2 ? 0.8 : 1))
    );
    for (let spoke = 0; spoke < 8; spoke++) {
      canvas.line(middle, corner(spoke, radius), colours[0], density);
      for (const size of [0.35, 0.65, 0.95]) {
        canvas.line(corner(spoke, radius * size), corner(spoke + 1, radius * size), colours[1], density);
      }
    }
  });
}

/** Light that gathers before a spell. */
export function glow(colours: Ramp, radius = 6): Part {
  return (canvas, { muzzle }, share) => {
    for (let index = 0; index < 10; index++) {
      const at = away(muzzle, chance(index) * TURN, radius * (1.2 + 1.6 * chance(index + 20)) * (1 - share) + 1);
      canvas.dot(at.x, at.y, pick(colours, chance(index + 3)));
    }
    canvas.disc(muzzle, radius * share, colours[2], 0.7);
    canvas.disc(muzzle, radius * share * 0.6, colours[1]);
    canvas.disc(muzzle, radius * share * 0.3, colours[0]);
  };
}

/** Snow in the wind over the whole target. */
export function storm(colours: Ramp, count = 26): Part {
  return on('targets', (canvas, figure, share, direction) => {
    const density = Math.min(1, share * 6) * fading(share, 0.75);
    for (let index = 0; index < count; index++) {
      const own = (share * 2.2 + chance(index)) % 1;
      const at = spot(figure, 0.5 + direction * (own * 1.1 - 0.55), 1.05 - own * 0.75 - chance(index + 60) * 0.3);
      canvas.streak({ x: at.x - direction * 5, y: at.y - 3 }, at, index % 3 ? 1 : 2, colours, 0.8, density);
    }
  });
}
