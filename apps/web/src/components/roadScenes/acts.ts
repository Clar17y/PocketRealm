import type { Part, Scene } from '../combat/animations/animations.types';
import { burst, cloud, debris, swing } from '../combat/animations/parts';
import { chance, noise, pick } from '../combat/animations/pixelCanvas';
import type { Point, Ramp, Sprite } from '../combat/animations/pixelCanvas';
import { COLOURS, SPRITES } from '../combat/animations/sprites.constants';
import { HERO_GAITS, SCENE_PICTURES } from './pictures.constants';
import { INK, speechBubble, write, writeLines, writeOnBoard } from './pixelText';
import { DROP } from './smallSprites.constants';
import type { Act, Actor, Direction, Drawing, Stage, View } from './roadScenes.types';

/** Out of sight, on the left and on the right. */
export const LEFT = -45;
export const RIGHT = 268;
export const HERO = 'hero';

type Ease = 'in' | 'out' | 'both' | 'none';

const EASES: Record<Ease, (share: number) => number> = {
  in: (share) => share * share,
  out: (share) => 1 - (1 - share) ** 2,
  both: (share) => share * share * (3 - 2 * share),
  none: (share) => share,
};

// ---------------------------------------------------------------- who is there

function actor(picture: string, x: number, layer: number, more: Partial<Actor> = {}): Actor {
  return {
    picture,
    pose: SCENE_PICTURES[picture]?.poses[0] ?? 'stand',
    x, y: 0, looks: -1, angle: 0, scale: 1, layer, density: 1, isBreathing: false, hasShadow: true, ...more,
  };
}

/** Somebody who breathes. Everybody but the hero looks to the left at first. */
export function being(picture: string, x: number, more?: Partial<Actor>): Actor {
  return actor(picture, x, 10, { isBreathing: true, ...more });
}

export function thing(picture: string, x: number, more?: Partial<Actor>): Actor {
  return actor(picture, x, 0, more);
}

/** The player. At first they are outside, on the left. */
export function hero(x = LEFT, more?: Partial<Actor>): Actor {
  return actor(HERO, x, 20, { isBreathing: true, looks: 1, ...more });
}

// ---------------------------------------------------------------- one after the other, or at once

export function inTurn(...acts: Act[]): Act {
  return {
    lasts: acts.reduce((sum, { lasts }) => sum + lasts, 0),
    run: (stage, ms) => {
      let begins = 0;
      for (const act of acts) {
        if (ms < begins) return;
        act.run(stage, Math.min(ms - begins, act.lasts));
        begins += act.lasts;
      }
    },
  };
}

export function together(...acts: Act[]): Act {
  return {
    lasts: Math.max(...acts.map(({ lasts }) => lasts)),
    run: (stage, ms) => acts.forEach((act) => act.run(stage, Math.min(ms, act.lasts))),
  };
}

export function wait(lasts: number): Act {
  return { lasts, run: () => undefined };
}

/** Something that only begins after a while. */
export function after(delay: number, ...acts: Act[]): Act {
  return inTurn(wait(delay), ...acts);
}

/** Something that goes on for ever. */
export function always(run: (stage: Stage, ms: number) => void): Act {
  return { lasts: Infinity, run };
}

/** Happens from one moment to the next. */
function instantly(run: (stage: Stage) => void): Act {
  return { lasts: 0, run };
}

/** Is only seen while it lasts. */
export function during(lasts: number, run: (stage: Stage, share: number, ms: number) => void): Act {
  return { lasts, run: (stage, ms) => { if (ms < lasts) run(stage, ms / lasts, ms); } };
}

// ---------------------------------------------------------------- what somebody does

/** Changes somebody from now on. */
export function set(name: string, change: Partial<Actor>): Act {
  return instantly((stage) => { Object.assign(stage.actors[name], change); });
}

export function pose(name: string, poseName: string, lasts = 0): Act {
  return inTurn(set(name, { pose: poseName }), wait(lasts));
}

export function turn(name: string, looks: Direction): Act {
  return set(name, { looks });
}

/** Several poses, one after the other, for so many milliseconds each. */
export function poses(name: string, names: readonly string[], each: number): Act {
  return inTurn(...names.map((one) => pose(name, one, each)));
}

type Measures = Partial<Pick<Actor, 'x' | 'y' | 'angle' | 'scale' | 'density'>>;

/** Glides to another place, height, angle, size or density. */
export function move(name: string, to: Measures, lasts: number, ease: Ease = 'both'): Act {
  return {
    lasts,
    run: (stage, ms) => {
      const one = stage.actors[name];
      const share = EASES[ease](lasts ? ms / lasts : 1);
      for (const key of Object.keys(to) as (keyof Measures)[]) one[key] += ((to[key] ?? 0) - one[key]) * share;
    },
  };
}

/** A figure is as tall as the hero, a horse needs longer steps. */
const STEP_PX = 11;
const LONG_STEP_PX = 22;

/** The pose depends on the way that is behind somebody, so that no foot slides. */
function stride(one: Actor, way: number): void {
  const gait = one.picture === HERO ? HERO_GAITS[one.pose] : SCENE_PICTURES[one.picture]?.gait;
  if (gait && gait.length > 1) {
    const step = Math.floor(way / (one.picture === HERO ? STEP_PX : LONG_STEP_PX)) % gait.length;
    one.pose = gait[step];
    if (one.picture === HERO) one.y += step % 2;
    return;
  }
  if (gait) [one.pose] = gait;
  one.y += Math.round(Math.abs(Math.sin(way / 9)) * 3);
}

interface WalkOptions {
  isBackwards?: boolean;
  /** Leans forward and raises dust. */
  isRunning?: boolean;
}

export function walk(name: string, to: number, lasts: number, { isBackwards, isRunning }: WalkOptions = {}): Act {
  return {
    lasts,
    run: (stage, ms) => {
      const one = stage.actors[name];
      const from = one.x;
      const way: Direction = to > from ? 1 : -1;
      if (to !== from) one.looks = isBackwards ? (-way as Direction) : way;
      one.x = from + (to - from) * (ms / lasts);
      if (ms >= lasts) return;
      stride(one, Math.abs(one.x - from));
      if (isRunning) {
        one.angle += way * 7;
        puffs(stage, name, ms, way);
      }
    },
  };
}

export function run(name: string, to: number, lasts: number): Act {
  return walk(name, to, lasts, { isRunning: true });
}

/** Little clouds of dust behind somebody who runs. */
function puffs(stage: Stage, name: string, ms: number, way: Direction): void {
  stage.behind.push((canvas, { placeOf }) => {
    const { x, y } = placeOf(name);
    for (let index = 0; index < 3; index++) {
      const share = ((ms / 300) + index / 3) % 1;
      const at = { x: x - way * (14 + share * 16), y: y - 2 - share * 5 };
      canvas.disc(at, 1 + share * 3, COLOURS.earth[share < 0.5 ? 0 : 1], 0.8 * (1 - share));
    }
  });
}

/** The hero goes on and on, and the view goes along. */
export function journey(way: number, lasts: number, { isRunning, name = HERO }: WalkOptions & { name?: string } = {}): Act {
  const walking: Act = {
    lasts,
    run: (stage, ms) => walk(name, stage.actors[name].x + way, lasts, { isRunning }).run(stage, ms),
  };
  return together(walking, pan(way, lasts));
}

/** Moves the view so far to the right. */
export function pan(way: number, lasts: number): Act {
  return { lasts, run: (stage, ms) => { stage.camera += way * (lasts ? ms / lasts : 1); } };
}

/** Jumps on the spot, or flies in an arc to another place. */
export function leap(name: string, lasts: number, height: number, to: { x?: number; y?: number; spins?: number } = {}): Act {
  return {
    lasts,
    run: (stage, ms) => {
      const one = stage.actors[name];
      const share = ms / lasts;
      one.x += ((to.x ?? one.x) - one.x) * share;
      one.y += ((to.y ?? one.y) - one.y) * share + height * 4 * share * (1 - share);
      if (share < 1) one.angle += 360 * (to.spins ?? 0) * share;
    },
  };
}

export function hops(name: string, times: number, each = 260, height = 6): Act {
  return inTurn(...Array.from({ length: times }, () => leap(name, each, height)));
}

/** Falls into the ground, until nothing is seen any more, not even a raised sword. */
export function fall(name: string, lasts: number): Act {
  return inTurn(set(name, { cut: 0 }), move(name, { y: -80 }, lasts, 'in'));
}

/** Trembles on the spot. */
export function tremble(name: string, lasts: number, size = 1): Act {
  return during(lasts, (stage, _, ms) => { stage.actors[name].x += Math.sin(ms / 14) > 0 ? size : -size; });
}

/** Carries something, or is carried, so far in front and above the feet. */
export function hold(name: string, by: string, x: number, y: number): Act {
  return set(name, { heldBy: { name: by, x, y } });
}

/** Lets go of it. It stays where it is. */
export function drop(name: string): Act {
  return instantly(({ actors }) => {
    const { heldBy } = actors[name];
    if (!heldBy) return;
    const holder = actors[heldBy.name];
    Object.assign(actors[name], { x: holder.x + heldBy.x * holder.looks, y: holder.y + heldBy.y, heldBy: undefined });
  });
}

export function hide(...names: string[]): Act {
  return instantly(({ actors }) => names.forEach((name) => { actors[name].density = 0; }));
}

export function show(...names: string[]): Act {
  return instantly(({ actors }) => names.forEach((name) => { actors[name].density = 1; }));
}

/** From here to there is water instead of the ground. */
export function flood(from: number, to: number): Act {
  return instantly((stage) => { stage.water = { from, to }; });
}

// ---------------------------------------------------------------- what is said and written

/** In capital letters. A line ends at a "/". */
export function say(name: string, text: string, lasts = 1200): Act {
  return during(lasts, (stage) => {
    stage.inFront.push((canvas, { topOf }) => {
      const { x, y } = topOf(name);
      speechBubble(canvas, text, { x, y: y - 1 });
    });
  });
}

interface LabelOptions {
  /** So far to the right of its middle. */
  x?: number;
  /** It is only seen in one of these poses. */
  inPoses?: readonly string[];
  /** On a board of its own, where the drawn one has no room for the text. */
  hasBoard?: boolean;
}

/** Writes on a board, a door or a sheet, so far above its foot. */
export function label(name: string, lines: readonly string[], up: number, { x = 0, inPoses, hasBoard }: LabelOptions = {}): Act {
  return always(({ on }) => {
    const before = on[name];
    on[name] = (canvas, view) => {
      before?.(canvas, view);
      const { density, pose: now } = view.stage.actors[name];
      if (density < 1 || (inPoses && !inPoses.includes(now))) return;
      const foot = view.placeOf(name);
      (hasBoard ? writeOnBoard : writeLines)(canvas, lines, { x: foot.x + x, y: foot.y - up });
    };
  });
}

// ---------------------------------------------------------------- what flies, burns and sparkles

interface EffectOptions {
  /** On whom it is seen. */
  on?: string;
  /** From whom it comes. */
  by?: string;
  isBehind?: boolean;
}

/** Everything that a fight animation has to know, for two people of this stage. */
function sceneOf({ figureOf, middleOf, stage }: View, on: string, by: string): Scene {
  const target = figureOf(on);
  const way = Math.sign(stage.actors[on].x - stage.actors[by].x) || stage.actors[by].looks;
  return {
    attacker: figureOf(by),
    direction: way as Direction,
    muzzle: middleOf(by),
    targets: [{ ...target, outcome: 'hit' }],
  };
}

/** A piece of a fight animation. Without `by`, somebody does it to themselves. */
export function effect(part: Part, lasts: number, { on = HERO, by = on, isBehind }: EffectOptions = {}): Act {
  return during(lasts, (stage, share, ms) => {
    (isBehind ? stage.behind : stage.inFront).push((canvas, view) => part(canvas, sceneOf(view, on, by), share, ms));
  });
}

/** A fire, which has to be kept `burning`. */
export function fire(x: number, more?: Partial<Actor>): Actor {
  return thing('fire', x, { hasShadow: false, ...more });
}

export function burning(name: string): Act {
  const { poses: flames } = SCENE_PICTURES.fire;
  return always(({ actors }, ms) => { actors[name].pose = flames[Math.floor(ms / 120) % flames.length]; });
}

/** A thin thread of smoke that never ends, as long as its place is not hidden. */
export function smoking(name: string, colours: Ramp = COLOURS.smoke): Act {
  return always((stage, ms) => {
    stage.inFront.push((canvas, { placeOf, stage: { actors } }) => {
      if (actors[name].density === 0) return;
      const { x, y } = placeOf(name);
      for (let index = 0; index < 9; index++) {
        const share = ((ms / 2600) + index / 9) % 1;
        const at = { x: x + Math.sin(share * 7 + index) * (1 + share * 4), y: y - share * 34 };
        canvas.disc(at, 1 + share * 2.2, colours[share < 0.5 ? 1 : 2], 0.6 * (1 - share));
      }
    });
  });
}

/** Smoke or dust where somebody stands. */
export function puff(name: string, lasts = 500, radius = 18, colours: Ramp = COLOURS.smoke): Act {
  return effect(cloud(colours, radius, { where: 'targets' }), lasts, { on: name });
}

/** Something small flies in an arc from one to another. */
export function toss(sprite: Sprite, from: string, to: string, lasts = 500, height = 24): Act {
  return during(lasts, (stage, share) => {
    stage.inFront.push((canvas, { middleOf }) => {
      const [begin, end] = [middleOf(from), middleOf(to)];
      canvas.sprite(sprite, {
        x: begin.x + (end.x - begin.x) * share,
        y: begin.y + (end.y - begin.y) * share - height * 4 * share * (1 - share),
      }, { angle: share * 6 });
    });
  });
}

/** A star that flashes now and then, for what somebody wants to have. */
export function glint(name: string, every = 1500, spread = 5): Act {
  return always((stage, ms) => {
    const share = (ms % every) / 350;
    if (share > 1) return;
    stage.inFront.push((canvas, { middleOf, stage: { actors } }) => {
      if (actors[name].density < 1) return;
      const turnNo = Math.floor(ms / every);
      const { x, y } = middleOf(name);
      const at: Point = { x: x + ((turnNo * 7) % (spread * 2)) - spread, y: y + ((turnNo * 5) % spread) - spread / 2 };
      const size = Math.sin(share * Math.PI) * 4;
      canvas.streak({ x: at.x - size, y: at.y }, { x: at.x + size, y: at.y }, 1, COLOURS.gold);
      canvas.streak({ x: at.x, y: at.y - size }, { x: at.x, y: at.y + size }, 1, COLOURS.gold);
      canvas.dot(at.x, at.y, COLOURS.gold[0]);
    });
  });
}

/** Floats up and down. */
export function bob(name: string, size = 2, lasts = 1800): Act {
  return always((stage, ms) => { stage.actors[name].y += Math.round(Math.sin((ms / lasts) * Math.PI * 2) * size); });
}

/** Everything trembles. */
export function quake(lasts = 300, size = 2): Act {
  return during(lasts, (stage, share, ms) => { stage.quake = (Math.sin(ms / 12) > 0 ? size : -size) * (1 - share); });
}

/** Draws something of its own, above everybody. */
export function drawing(lasts: number, draw: (share: number, ms: number) => Drawing): Act {
  return during(lasts, (stage, share, ms) => { stage.inFront.push(draw(share, ms)); });
}

/** It becomes evening, or day again. */
export function dusk(to: number, lasts: number): Act {
  return { lasts, run: (stage, ms) => { stage.dusk += (to - stage.dusk) * (lasts ? ms / lasts : 1); } };
}

/** Notes, hearts and leaves that rise from somebody. */
export function notes(name: string, lasts: number, signs = '♪', colours: Ramp = COLOURS.gold): Act {
  return drawing(lasts, (_, ms) => (canvas, { topOf }) => {
    const { x, y } = topOf(name);
    for (let index = 0; index < 4; index++) {
      const own = ((ms / 1100) + index / 4) % 1;
      if (ms / 1100 + index / 4 < 1) continue;
      const at = { x: x - 4 + Math.sin(own * 5 + index) * 7 - own * 10, y: y + 4 - own * 24 };
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) write(canvas, signs[index % signs.length], { x: at.x + dx, y: at.y + dy }, INK);
      write(canvas, signs[index % signs.length], at, colours[index % 2]);
    }
  });
}

// ---------------------------------------------------------------- what the hero often does

/** A walk of one second leads so far. */
const MS_PER_PX = 11;

/** Comes in from the left. */
export function enter(x = 62): Act {
  return inTurn(walk(HERO, x, (x - LEFT) * MS_PER_PX), wait(150));
}

/** Walks on, out of sight. */
export function goOn(lasts = 2000): Act {
  return inTurn(set(HERO, { pose: 'stand' }), walk(HERO, RIGHT, lasts));
}

/** Puts the weapons away, goes there, bends down for a while and stands up again. */
export function reachFor(x: number, lasts: number, staysFor = 500, ...meanwhile: Act[]): Act {
  return inTurn(
    set(HERO, { pose: 'free' }),
    walk(HERO, x, lasts),
    together(pose(HERO, 'reach', staysFor), ...meanwhile),
    pose(HERO, 'free'),
  );
}

/** So high above the ground are the feet of who sits in the saddle of the horse. */
const SADDLE = 7;

/** Gets on a horse that stands there. Then both look to the right. */
export function mount(horse: string, x: number): Act {
  return inTurn(
    set(HERO, { pose: 'free' }),
    walk(HERO, x - 28, 400),
    leap(HERO, 380, 20, { x, y: SADDLE }),
    set(HERO, { pose: 'ride', hasShadow: false }),
    turn(horse, 1),
    hold(HERO, horse, -3, SADDLE),
  );
}

/** Strikes at somebody. */
export function strike(at: string, colours: Ramp = COLOURS.steel): Act {
  return inTurn(
    pose(HERO, 'guard', 260),
    together(pose(HERO, 'strike', 320), effect(swing(colours), 300, { on: at, by: HERO }), after(80, tremble(at, 200))),
    pose(HERO, 'stand'),
  );
}

/** Works on something with a tool: sparks fly, so many times. */
export function work(at: string, times: number, each = 380): Act {
  return inTurn(
    ...Array.from({ length: times }, () => together(
      poses(HERO, ['free', 'reach'], each / 2),
      after(each / 2, together(effect(burst(COLOURS.fire, 9), each / 2, { on: at }), tremble(at, each / 2))),
    )),
    pose(HERO, 'free'),
  );
}

/** Everybody vanishes in a cloud of dust, out of which fly stars and stones. */
export function brawl(names: readonly string[], x: number, lasts: number): Act {
  const cover: Act = {
    lasts,
    run: ({ actors }, ms) => { if (ms > 150 && ms < lasts - 150) names.forEach((name) => { actors[name].density = 0; }); },
  };
  const dust = drawing(lasts, (share, ms) => (canvas, { stage: { camera } }) => {
    const grown = Math.min(1, share * 8, (1 - share) * 8);
    const middle = { x: x - camera + Math.sin(ms / 70) * 2, y: 58 };
    canvas.paint(middle, 46 * grown, (dx, dy) => {
      const edge = Math.hypot(dx, dy * 1.35) / (44 * grown);
      const lumps = noise(dx / 7 + ms / 130, dy / 7 - ms / 170);
      if (edge > 0.72 + lumps * 0.4) return undefined;
      return pick(COLOURS.smoke.slice(0, 4), lumps * 0.75 + edge * 0.3 - 0.1);
    });
    for (let index = 0; index < 6; index++) {
      const own = (ms / 520 + index / 6) % 1;
      const angle = chance(index + Math.floor(ms / 520 + index / 6) * 7) * Math.PI - Math.PI;
      const at = { x: middle.x + Math.cos(angle) * 54 * own, y: middle.y + Math.sin(angle) * 44 * own + 26 * own * own };
      canvas.sprite(index % 2 ? SPRITES.star : SPRITES.pebble, at, { angle: own * 9 });
    }
  });
  return together(cover, dust);
}

/** Water that is thrown up. */
export function splash(name: string): Act {
  return effect(debris([DROP], 12, 26, { where: 'targets', up: 0.3, height: 30 }), 800, { on: name });
}

/** The view moves on to somebody else for a while, and comes back. */
export function lookAt(way: number, lasts: number, ...meanwhile: Act[]): Act {
  return inTurn(pan(way, 700), together(wait(lasts), ...meanwhile), pan(-way, 600));
}

/** A short bow of the head. */
export function nod(name: string, times = 1): Act {
  return inTurn(...Array.from({ length: times }, () => inTurn(move(name, { y: -3 }, 140), move(name, { y: 0 }, 160))));
}
