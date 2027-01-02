import type { WornGear } from '@pocketrealm/shared';
import { LAYERS } from '../combat/HeroFigure';
import type { Picture } from './roadScenes.types';

/** A strip in public/assets/hero has three poses of this size. */
export const STRIP = { width: 96, height: 80 };
/** Between the legs of the standing hero, and where the feet are. */
const FOOT = { x: 34, y: 77 };
const HIP = 52;

/** A leg that is turned by an angle, around a hip at this column. */
interface Leg { angle: number; hip: number }
interface Seat { rear?: Leg; front: Leg; down: number }

/** Who sits on the ground stretches both legs forward, and the rest of the body comes down. */
const GROUND: Seat = { rear: { angle: -116, hip: 31 }, front: { angle: -76, hip: 37 }, down: 18 };
/** On a horse only the near leg is seen. */
const SADDLE: Seat = { front: { angle: -34, hip: 35 }, down: 0 };

type LayerSlot = (typeof LAYERS)[number]['slot'];

const WEAPONS: readonly LayerSlot[] = ['main_hand', 'off_hand'];
/** What covers the legs, or hangs over them, and has to move with them. */
const ON_THE_LEGS: readonly LayerSlot[] = ['body', 'legs', 'boots', 'chest'];

interface Step {
  /** How far the rear and the front foot are from where they stand: forwards, and up. */
  rear: [forward: number, up: number];
  front: [forward: number, up: number];
}

/** From one step to the next: both feet on the ground, the rear one passes, both on the ground, the other one passes. */
const STEPS: Step[] = [
  { rear: [0, 0], front: [0, 0] },
  { rear: [10, 5], front: [-8, 0] },
  { rear: [2, 0], front: [-1, 0] },
  { rear: [8, 0], front: [-9, 5] },
];

interface PoseOptions {
  frame?: 0 | 1 | 2;
  isArmed?: boolean;
  step?: Step;
  seat?: Seat;
}

const STROLL = STEPS.map((step): PoseOptions => ({ step }));
const CARRY = STEPS.map((step): PoseOptions => ({ step, isArmed: false }));

/** Every pose of the hero, made of the three that are drawn. */
const POSES = {
  stand: {},
  strike: { frame: 1 },
  guard: { frame: 2 },
  /** The same without weapons, for who has to reach for something or carry it. */
  free: { isArmed: false },
  reach: { frame: 1, isArmed: false },
  sit: { isArmed: false, seat: GROUND },
  ride: { isArmed: false, seat: SADDLE },
  walk1: STROLL[0],
  walk2: STROLL[1],
  walk3: STROLL[2],
  walk4: STROLL[3],
  carry1: CARRY[0],
  carry2: CARRY[1],
  carry3: CARRY[2],
  carry4: CARRY[3],
} satisfies Record<string, PoseOptions>;

export const HERO_POSES = Object.keys(POSES);

/** The pictures that the hero consists of, from the rearmost to the foremost. */
export function heroLayers(gear: WornGear): { slot: LayerSlot; name: string }[] {
  return LAYERS.flatMap(({ slot, empty }) => {
    const name = slot === 'body' ? empty : gear[slot] ?? empty;
    return name ? [{ slot, name }] : [];
  }).reverse();
}

/** Turns a leg around the hip. */
function bend(x: number, y: number, { angle, hip }: Leg, down: number): [x: number, y: number] {
  const turn = (angle / 180) * Math.PI;
  const [across, along] = [x - hip, y - HIP];
  return [
    Math.round(hip + across * Math.cos(turn) - along * Math.sin(turn)),
    Math.round(HIP + down + across * Math.sin(turn) + along * Math.cos(turn)),
  ];
}

/** Puts the hero together from the strips of the gear, in every pose. */
export function dressHero(layers: { slot: LayerSlot; pixels: Uint32Array }[]): Picture[] {
  const { width, height } = STRIP;

  const pictureOf = ({ frame = 0, isArmed = true, step = STEPS[0], seat }: PoseOptions): Picture => {
    const pixels = new Uint32Array(width * height);
    const worn = layers.filter(({ slot }) => isArmed || !WEAPONS.includes(slot));

    /** Copies what `goesTo` gives a place. Every row of a leg is moved as a whole. */
    const copy = (strip: Uint32Array, goesTo: (x: number, y: number) => [x: number, y: number] | undefined) => {
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const pixel = strip[y * width * 3 + frame * width + x];
          const [column, row] = (pixel && goesTo(x, y)) || [-1, -1];
          if (column >= 0 && column < width && row >= 0 && row < height) pixels[row * width + column] = pixel;
        }
      }
    };
    const isLeg = (slot: LayerSlot, y: number) => frame !== 1 && y > HIP && ON_THE_LEGS.includes(slot);

    for (const { slot, pixels: strip } of worn) {
      if (slot === 'main_hand') copy(strip, (x, y) => [x, y]);
    }
    for (const [isFront, [forward, up]] of [[false, step.rear], [true, step.front]] as const) {
      for (const { slot, pixels: strip } of worn) {
        copy(strip, (x, y) => {
          if (!isLeg(slot, y) || (x >= FOOT.x) !== isFront) return undefined;
          if (seat) {
            const leg = isFront ? seat.front : seat.rear;
            return leg && bend(x, y, leg, seat.down);
          }
          const depth = (y - HIP) / (FOOT.y - HIP);
          return [Math.round(x + forward * depth), Math.round(y - up * depth)];
        });
      }
    }
    for (const { slot, pixels: strip } of worn) {
      if (slot !== 'main_hand') copy(strip, (x, y) => (isLeg(slot, y) ? undefined : [x, y + (seat?.down ?? 0)]));
    }
    return { width, height, pixels, foot: FOOT, looks: 1 };
  };

  return Object.values(POSES).map(pictureOf);
}
