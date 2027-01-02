import { ramp } from '../combat/animations/pixelCanvas';
import type { Ramp } from '../combat/animations/pixelCanvas';

/** How the stage looks in a zone. */
export interface ZoneLook {
  /** Which part of the zone's picture is behind the stage, in percent from its upper edge. */
  view: number;
  /** The ground, from its edge down. */
  ground: Ramp;
  /** The blades that grow on it. Without them stones lie there. */
  grass?: Ramp;
  water: Ramp;
  /** What drifts through the air, so many art pixels to the right and down in a second. */
  air: { colours: Ramp; count: number; drift: [right: number, down: number]; isBlinking?: boolean };
}

const CLEAR = ramp('d8f4ff 7cc4e8 3a7fb8 24527f');
const MURKY = ramp('d8f08a 7f9f4c 48632f 2a3c22');
const DEEP = ramp('b8fff0 58b8b0 2c6f74 1b464e');

const ANYWHERE: ZoneLook = {
  view: 80,
  ground: ramp('a98a5c 7d6340 57442c 35291b'),
  grass: ramp('a5b45a 6f7f3a 465426'),
  water: CLEAR,
  air: { colours: ramp('fff3c8 d8c48a'), count: 8, drift: [6, 2] },
};

const ZONE_LOOKS: Readonly<Record<string, ZoneLook>> = {
  'Forest Edge': {
    view: 52,
    ground: ramp('d09a66 a46c42 74492c 4a2e1c'),
    grass: ramp('c8dc62 86a636 4f7224'),
    water: CLEAR,
    air: { colours: ramp('fffbd0 ffe68a'), count: 14, drift: [4, 3] },
  },
  'Deep Forest': {
    view: 92,
    ground: ramp('55685c 3a4a44 28342f 171f1e'),
    grass: ramp('6fa07a 456f56 2b4a3c'),
    water: CLEAR,
    air: { colours: ramp('d8ffe8 8fe0c8'), count: 10, drift: [3, -2], isBlinking: true },
  },
  'Cave Entrance': {
    view: 88,
    ground: ramp('b98250 875a34 5c3c24 332115'),
    water: CLEAR,
    air: { colours: ramp('ffd070 ff8a2e'), count: 12, drift: [2, -9] },
  },
  'Deep Mines': {
    view: 85,
    ground: ramp('7d6a52 594a3a 3d3229 221c18'),
    water: CLEAR,
    air: { colours: ramp('d8c8a8 9a8a70'), count: 12, drift: [1, 5] },
  },
  'Crystal Caverns': {
    view: 70,
    ground: ramp('7468ac 4c4480 332d5a 1b1835'),
    water: CLEAR,
    air: { colours: ramp('ffffff a8f0ff ffb0f0'), count: 14, drift: [0, -2], isBlinking: true },
  },
  'Ancient Grove': {
    view: 65,
    ground: ramp('4f8272 35605a 24454a 142a30'),
    grass: ramp('8fe89a 4fa872 2f7460'),
    water: CLEAR,
    air: { colours: ramp('e8ffb0 a0ffc0 d0a0ff'), count: 14, drift: [2, -3], isBlinking: true },
  },
  'Whispering Plains': {
    view: 60,
    ground: ramp('e0a050 b07434 7c4f28 4c2f1a'),
    grass: ramp('ffe88a e8ae48 b87c2c'),
    water: CLEAR,
    air: { colours: ramp('fff8d8 ffe49a'), count: 14, drift: [22, 3] },
  },
  'Haunted Marsh': {
    view: 75,
    ground: ramp('66724a 495438 333c2a 1d241b'),
    grass: ramp('b4cc52 78923e 4b602e'),
    water: MURKY,
    air: { colours: ramp('e8ff9a a0e04a'), count: 10, drift: [3, -4], isBlinking: true },
  },
  'Sunken Ruins': {
    view: 60,
    ground: ramp('6c8a88 4c686a 354c50 1e3034'),
    water: DEEP,
    air: { colours: ramp('c8fff4 70d8cc'), count: 12, drift: [0, -6] },
  },
};

export function zoneLook(zoneName: string): ZoneLook {
  return ZONE_LOOKS[zoneName] ?? ANYWHERE;
}
