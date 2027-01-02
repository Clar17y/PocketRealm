import type { Look, Stance } from './animations.types';
import {
  aura, building, burst, claws, cloud, crosshair, debris, dome, dust, flames, flying, glow, nocked, orb, rain, rings,
  ripples, rising, shot, sparks, spikes, stab, stamp, storm, stream, stuck, swing, thunder, together, tornado, waves,
} from './parts';
import type { Ramp, Sprite } from './pixelCanvas';
import { bubble, COLOURS, SPRITES } from './sprites.constants';

const { steel, fire, ice, arcane, shadow, venom, gold, blood, earth, nature, water, smoke, lightning } = COLOURS;
const STONES = [SPRITES.rock, SPRITES.pebble];

export type WeaponKind = 'sword' | 'dagger' | 'mace' | 'bow' | 'crossbow' | 'staff' | 'fist';
type Parts = Look['parts'];

/** An arrow is drawn back, flies and stays in the target for a moment. */
function arrow(sprite: Sprite, releaseMs: number, landsMs: number, options: Parameters<typeof shot>[1] = {}): Parts {
  return [
    [0, releaseMs, nocked(sprite)],
    [releaseMs, landsMs, shot(flying(sprite), options)],
    [landsMs, landsMs + 380, stuck(sprite, options)],
  ];
}

/** The spell gathers at the end of the staff and flies to the target. */
function bolt(colours: Ramp, size: number, releaseMs: number, landsMs: number): Parts {
  return [
    [0, releaseMs + 20, glow(colours, size * 1.4)],
    [releaseMs, landsMs, shot(orb(colours, size))],
  ];
}

function shooting(sprite: Sprite): Record<string, Look> {
  return {
    light_attack: {
      stance: 'aim',
      landsMs: 290,
      parts: [
        ...arrow(sprite, 110, 290, { trail: steel, trailWidth: 2 }),
        [290, 490, sparks(steel, 8, 14)],
      ],
    },
    normal_attack: {
      stance: 'aim',
      landsMs: 320,
      parts: [
        ...arrow(sprite, 150, 320, { trail: steel, trailWidth: 4 }),
        [320, 500, burst(steel, 10)],
        [320, 570, sparks(steel, 12, 20)],
      ],
    },
    heavy_attack: {
      stance: 'aim',
      landsMs: 380,
      parts: [
        [0, 240, glow(gold, 7)],
        ...arrow(sprite, 220, 380, { trail: gold, trailWidth: 9 }),
        [380, 620, burst(gold, 18)],
        [380, 680, sparks(gold, 20, 30)],
        [380, 660, rings(gold, 6, 27, { where: 'hits' })],
      ],
    },
  };
}

/** The three attacks that everybody can do look like the weapon in the hand. */
const WEAPON_LOOKS: Record<WeaponKind, Record<string, Look>> = {
  sword: {
    light_attack: {
      stance: 'charge',
      landsMs: 130,
      parts: [
        [60, 270, swing(steel, { width: 4, radius: 22, arc: [-100, 40] })],
        [130, 330, sparks(steel, 8, 14)],
      ],
    },
    normal_attack: {
      stance: 'charge',
      landsMs: 140,
      parts: [
        [60, 320, swing(steel, { width: 8, radius: 28 })],
        [140, 320, burst(steel, 9)],
        [140, 400, sparks(gold, 12, 20)],
      ],
    },
    heavy_attack: {
      stance: 'charge',
      landsMs: 190,
      parts: [
        [70, 410, swing(fire, { width: 13, radius: 35, arc: [-170, 70] })],
        [190, 430, burst(gold, 18)],
        [190, 560, sparks(fire, 22, 32)],
      ],
    },
  },
  dagger: {
    light_attack: {
      stance: 'charge',
      landsMs: 110,
      parts: [
        [60, 220, swing(steel, { width: 4, radius: 16, arc: [-70, 60] })],
        [110, 290, sparks(steel, 6, 11)],
      ],
    },
    normal_attack: {
      stance: 'charge',
      landsMs: 120,
      parts: [
        [40, 230, swing(steel, { width: 5, radius: 19, arc: [-80, 60] })],
        [140, 350, swing(steel, { width: 5, radius: 19, arc: [80, -60] })],
        [120, 330, sparks(steel, 9, 15)],
      ],
    },
    heavy_attack: {
      stance: 'charge',
      landsMs: 160,
      parts: [
        [70, 350, stab(steel, 7)],
        [160, 380, burst(gold, 15)],
        [160, 480, sparks(gold, 16, 24)],
      ],
    },
  },
  mace: {
    light_attack: {
      stance: 'charge',
      landsMs: 140,
      parts: [
        [60, 250, swing(smoke, { width: 5, radius: 21, arc: [-110, 30] })],
        [140, 340, burst(steel, 10)],
      ],
    },
    normal_attack: {
      stance: 'charge',
      landsMs: 150,
      parts: [
        [60, 290, swing(smoke, { width: 8, radius: 26, arc: [-130, 30] })],
        [150, 370, burst(gold, 14)],
        [150, 420, sparks(steel, 12, 22)],
      ],
    },
    heavy_attack: {
      stance: 'charge',
      landsMs: 210,
      isQuake: true,
      parts: [
        [70, 370, swing(smoke, { width: 13, radius: 34, arc: [-170, 40] })],
        [210, 640, dust(26)],
        [210, 580, ripples(earth, 10, 40)],
        [210, 450, burst(gold, 20)],
        [210, 680, debris(STONES, 7, 30)],
      ],
    },
  },
  bow: shooting(SPRITES.arrow),
  crossbow: shooting(SPRITES.quarrel),
  staff: {
    light_attack: {
      stance: 'cast',
      landsMs: 330,
      parts: [
        ...bolt(arcane, 3.2, 110, 330),
        [330, 540, burst(arcane, 10)],
        [330, 580, sparks(arcane, 10, 16)],
      ],
    },
    normal_attack: {
      stance: 'cast',
      landsMs: 360,
      parts: [
        ...bolt(arcane, 4.6, 140, 360),
        [360, 590, burst(arcane, 14)],
        [360, 660, sparks(arcane, 16, 24)],
      ],
    },
    heavy_attack: {
      stance: 'cast',
      landsMs: 430,
      parts: [
        ...bolt(arcane, 7, 210, 430),
        [430, 850, cloud(arcane, 21)],
        [430, 720, rings(arcane, 8, 34, { where: 'hits' })],
        [430, 800, sparks(arcane, 22, 34)],
      ],
    },
  },
  fist: {
    light_attack: {
      stance: 'charge',
      landsMs: 120,
      parts: [[120, 320, burst(steel, 9)]],
    },
    normal_attack: {
      stance: 'charge',
      landsMs: 130,
      parts: [[130, 350, burst(gold, 13)], [130, 360, sparks(steel, 8, 16)]],
    },
    heavy_attack: {
      stance: 'charge',
      landsMs: 170,
      parts: [
        [170, 420, burst(gold, 19)],
        [170, 480, rings(steel, 8, 28, { where: 'hits' })],
        [170, 480, sparks(gold, 16, 26)],
      ],
    },
  },
};

/** Something happens to the one who makes the move, nobody is attacked. */
function atHome(...parts: Parts): Look {
  return { stance: 'stay', landsMs: 0, parts };
}

function drinking(colours: Ramp, ...more: Parts): Look {
  return atHome(
    [0, 900, aura(colours.slice(0, 3))],
    [0, 1000, rising(bubble(colours), 12)],
    ...more,
  );
}

/** Every other move has a look of its own, whatever its owner holds. */
const MOVE_LOOKS: Record<string, Look> = {
  defend: atHome(
    [0, 700, stamp(SPRITES.shield, { where: 'self', across: 0.9, up: 0.44, from: [-10, 0] })],
    [180, 480, burst(gold, 14, { where: 'self', across: 1.02, up: 0.44 })],
  ),
  counter: atHome(
    [0, 340, swing(steel, { where: 'self', width: 6, radius: 33, arc: [-75, 55] })],
    [120, 480, swing(steel, { where: 'self', width: 6, radius: 33, arc: [75, -55] })],
    [200, 520, burst(gold, 16, { where: 'self', across: 0.98, up: 0.46 })],
  ),
  ward: atHome([0, 950, dome(ice)]),

  use_hp_potion: drinking(blood, [100, 1000, rising(SPRITES.cross, 5)]),
  use_stamina_potion: drinking(venom),
  use_mana_potion: drinking(water),
  use_cleanse_potion: drinking(nature, [100, 1000, rising(SPRITES.leaf, 6)]),
  use_resist_potion: drinking(gold, [150, 950, dome(gold)]),
  use_elixir_of_power: drinking(fire, [100, 1000, flames(fire, 44, 'self')]),

  power_strike: {
    stance: 'charge',
    landsMs: 160,
    parts: [
      [50, 380, stab(fire, 13, 56)],
      [160, 420, burst(gold, 19)],
      [160, 540, sparks(gold, 20, 32)],
    ],
  },
  cleave: {
    stance: 'charge',
    landsMs: 170,
    parts: [
      [60, 430, swing(blood, { width: 12, radius: 37, arc: [-175, 75], squash: 0.62 })],
      [170, 430, sparks(blood, 16, 26)],
    ],
  },
  battle_cry: atHome(
    [0, 900, aura(blood)],
    [0, 900, stamp(SPRITES.horn, { where: 'self', across: 0.82, up: 0.74, from: [-4, 8] })],
    [120, 850, waves(blood, { across: 0.9, up: 0.72 })],
  ),
  devastating_blow: {
    stance: 'charge',
    landsMs: 240,
    isQuake: true,
    parts: [
      [60, 340, swing(smoke, { width: 9, radius: 34, arc: [-165, 20] })],
      [240, 840, dust(36)],
      [240, 640, ripples(earth, 12, 46)],
      [40, 620, stamp(SPRITES.hammer, { from: [-26, -34], turn: [-75, 0], up: 0.42, isMirrored: true })],
      [240, 470, burst(gold, 20)],
      [240, 820, debris(STONES, 9, 36, { height: 30 })],
    ],
  },
  berserker_rage: atHome(
    [0, 1100, flames(fire, 62, 'self')],
    [0, 900, aura(blood)],
  ),
  execute: {
    stance: 'charge',
    landsMs: 240,
    parts: [
      [20, 560, stamp(SPRITES.axe, { where: 'targets', from: [-6, -46], up: 0.56 })],
      [240, 500, burst(blood, 20)],
      [240, 560, sparks(blood, 22, 34)],
      [240, 740, debris([SPRITES.drop], 7, 28, { up: 0.4, height: 22 })],
    ],
  },
  titans_wrath: {
    stance: 'charge',
    landsMs: 260,
    isQuake: true,
    parts: [
      [60, 430, swing(gold, { width: 14, radius: 38, arc: [-175, 75] })],
      [200, 600, thunder(lightning)],
      [260, 660, ripples(lightning, 12, 50)],
      [260, 560, burst(lightning, 25)],
      [260, 860, debris(STONES, 9, 38, { height: 32 })],
    ],
  },
  rending_slash: {
    stance: 'charge',
    landsMs: 150,
    parts: [
      [50, 480, claws(blood, 3, 44, 7)],
      [150, 680, debris([SPRITES.drop], 7, 26, { up: 0.4 })],
    ],
  },
  venomous_strike: {
    stance: 'charge',
    landsMs: 140,
    parts: [
      [50, 350, swing(venom, { width: 9, radius: 29 })],
      [140, 700, cloud(venom.slice(1), 17, { drift: 8 })],
      [140, 680, debris([SPRITES.venomDrop], 7, 24, { up: 0.4 })],
    ],
  },
  flame_sword: {
    stance: 'charge',
    landsMs: 150,
    parts: [
      [50, 410, swing(fire, { width: 12, radius: 32, arc: [-140, 60] })],
      [150, 860, flames(fire, 46)],
      [150, 600, sparks(fire, 18, 30)],
    ],
  },
  whirlwind: {
    stance: 'charge',
    landsMs: 200,
    parts: [
      [0, 480, tornado(steel)],
      [120, 430, swing(steel, { width: 9, radius: 33, arc: [-200, 110], squash: 0.5 })],
      [200, 420, burst(steel, 12)],
      [200, 540, sparks(steel, 14, 26)],
    ],
  },

  aimed_shot: {
    stance: 'aim',
    landsMs: 420,
    parts: [
      [0, 540, crosshair(blood)],
      ...arrow(SPRITES.arrow, 290, 420, { trail: gold, trailWidth: 5 }),
      [420, 650, burst(gold, 16)],
      [420, 710, sparks(gold, 14, 24)],
    ],
  },
  crippling_shot: {
    stance: 'aim',
    landsMs: 290,
    parts: [
      ...arrow(SPRITES.arrow, 140, 290, { trail: water, trailWidth: 4, up: 0.12 }),
      [290, 700, ripples(water, 28, 10, { count: 2 })],
      [290, 640, dust(20)],
      [290, 650, debris(STONES, 5, 20, { height: 12 })],
    ],
  },
  eagle_eye: atHome(
    [0, 520, rings(gold, 40, 6, { across: 0.62, up: 0.84, count: 2 })],
    [0, 950, aura(gold)],
    [420, 800, burst(gold, 14, { where: 'self', across: 0.62, up: 0.84 })],
  ),
  volley: {
    stance: 'aim',
    landsMs: 440,
    parts: [
      [0, 90, nocked(SPRITES.arrow)],
      [80, 260, shot(flying(SPRITES.arrow), { trail: steel, trailWidth: 2, up: 2.4 })],
      [200, 740, rain(flying(SPRITES.arrow), { count: 10, angle: 68, trail: steel })],
      [440, 780, sparks(steel, 16, 24, { up: 0.15 })],
      [440, 860, dust(28)],
    ],
  },
  snipers_mark: {
    stance: 'aim',
    landsMs: 300,
    parts: [[0, 1000, crosshair(blood)], [420, 800, rings(blood, 14, 27, { where: 'hits' })]],
  },
  piercing_shot: {
    stance: 'aim',
    landsMs: 300,
    parts: [
      [0, 160, glow(ice, 5)],
      [0, 160, nocked(SPRITES.arrow)],
      [150, 300, shot(flying(SPRITES.arrow), { trail: ice, trailWidth: 6 })],
      [260, 560, stab(ice, 7, 50, true)],
      [300, 520, burst(ice, 15)],
      [300, 660, debris([SPRITES.shard, SPRITES.pebble], 5, 30, { up: 0.4 })],
    ],
  },
  death_mark: {
    stance: 'aim',
    landsMs: 430,
    parts: [
      [0, 420, rings(shadow, 30, 8, { where: 'targets', count: 2, width: 3 })],
      ...arrow(SPRITES.shadowArrow, 280, 430, { trail: shadow, trailWidth: 9 }),
      [430, 1000, cloud(shadow.slice(1), 28)],
      [430, 1150, stamp(SPRITES.skull, { up: 0.6, from: [0, 12] })],
      [430, 800, sparks(shadow, 20, 34)],
    ],
  },
  barbed_arrow: {
    stance: 'aim',
    landsMs: 280,
    parts: [
      ...arrow(SPRITES.barbedArrow, 140, 280, { trail: blood, trailWidth: 4 }),
      [280, 480, burst(blood, 12)],
      [280, 760, debris([SPRITES.drop], 8, 24, { up: 0.4 })],
    ],
  },
  flame_arrow: {
    stance: 'aim',
    landsMs: 300,
    parts: [
      [0, 170, glow(fire, 6)],
      ...arrow(SPRITES.flameArrow, 150, 300, { trail: fire, trailWidth: 10 }),
      [300, 740, cloud(fire, 17)],
      [300, 900, flames(fire, 36)],
    ],
  },
  shadow_arrow: {
    stance: 'aim',
    landsMs: 300,
    parts: [
      ...arrow(SPRITES.shadowArrow, 150, 300, { trail: shadow, trailWidth: 9 }),
      [300, 740, cloud(shadow.slice(1), 19)],
      [380, 1050, stream(blood)],
    ],
  },
  scatter_shot: {
    stance: 'aim',
    landsMs: 270,
    parts: [
      ...arrow(SPRITES.arrow, 130, 270, { trail: steel, trailWidth: 2, aside: -14 }),
      ...arrow(SPRITES.arrow, 130, 270, { trail: steel, trailWidth: 2, aside: 14 }),
      ...arrow(SPRITES.arrow, 130, 270, { trail: steel, trailWidth: 2 }),
      [270, 470, burst(steel, 12)],
      [270, 570, sparks(steel, 16, 26)],
    ],
  },

  fire_bolt: {
    stance: 'cast',
    landsMs: 380,
    parts: [
      ...bolt(fire, 5.6, 150, 380),
      [380, 840, cloud(fire, 21)],
      [380, 760, sparks(fire, 18, 32)],
      [420, 900, flames(fire, 26)],
    ],
  },
  minor_heal: atHome(
    [0, 900, aura(nature)],
    [0, 1000, rising(SPRITES.cross, 12)],
  ),
  heal_ally: atHome(
    [0, 900, aura(gold)],
    [0, 1000, rising(SPRITES.cross, 8)],
    [80, 1000, stamp(SPRITES.heart, { where: 'self', up: 0.5 })],
  ),
  regeneration: atHome(
    [0, 850, tornado(nature, 'self', 46)],
    [0, 1050, rising(SPRITES.leaf, 12)],
  ),
  frost_nova: {
    stance: 'cast',
    landsMs: 300,
    parts: [
      [0, 140, glow(ice, 8)],
      [60, 460, ripples(ice, 8, 74, { where: 'self', width: 7 })],
      [270, 950, spikes(ice, 5, 36, 10)],
      [300, 720, sparks(ice, 20, 30)],
      [300, 950, rising(SPRITES.snowflake, 6, 'hits')],
    ],
  },
  enhanced_fortitude: atHome(
    [0, 1050, dome(gold)],
    [60, 900, stamp(SPRITES.armour, { where: 'self', across: 0.52, up: 0.56, from: [0, -10] })],
  ),
  arcane_blast: {
    stance: 'cast',
    landsMs: 430,
    parts: [
      ...bolt(arcane, 7.5, 210, 430),
      [430, 900, cloud(arcane, 24)],
      [430, 700, burst(arcane, 24)],
      [430, 800, rings(arcane, 10, 40, { where: 'hits', width: 3 })],
      [430, 940, debris([SPRITES.crystal], 6, 34, { up: 0.4, height: 24 })],
    ],
  },
  meteor_strike: {
    stance: 'cast',
    landsMs: 540,
    isQuake: true,
    parts: [
      [0, 300, glow(fire, 9)],
      [0, 540, ripples(fire, 32, 14, { where: 'targets', width: 2, count: 2 })],
      [130, 540, rain(together(orb(fire, 10), flying(SPRITES.meteor)), {
        count: 1, angle: 62, height: 130, up: 0.2, trail: fire,
      })],
      [540, 1150, cloud(fire, 34, { up: 0.34, drift: 10 })],
      [540, 940, ripples(fire, 14, 58, { width: 5 })],
      [540, 1140, debris(STONES, 10, 42, { height: 36 })],
      [580, 1250, flames(fire, 36)],
    ],
  },
  earth_spikes: {
    stance: 'cast',
    landsMs: 260,
    parts: [
      [0, 180, glow(earth, 6)],
      [60, 520, dust(28, 'targets')],
      [220, 960, spikes(earth, 5, 46, 12)],
      [260, 800, debris(STONES, 8, 32, { height: 26 })],
    ],
  },
  life_drain: {
    stance: 'cast',
    landsMs: 280,
    parts: [
      [0, 280, glow(blood, 7)],
      [60, 420, rings(blood, 26, 6, { where: 'targets', count: 2 })],
      [220, 1050, stream(blood)],
      [620, 1150, rising(SPRITES.cross, 5)],
    ],
  },
  curse: {
    stance: 'cast',
    landsMs: 320,
    parts: [
      [0, 200, glow(shadow, 7)],
      [120, 1000, cloud(shadow.slice(1), 27, { where: 'targets', up: 0.5, drift: 8 })],
      [240, 1100, stamp(SPRITES.doll, { where: 'targets', up: 0.56, from: [0, -10] })],
    ],
  },
  enfeeble: {
    stance: 'cast',
    landsMs: 320,
    parts: [
      [0, 200, glow(shadow, 7)],
      [120, 1000, cloud(shadow.slice(1), 24, { where: 'targets', up: 0.66, drift: -26 })],
      [300, 1000, ripples(shadow, 30, 8, { where: 'targets', count: 3 })],
    ],
  },
  blizzard: {
    stance: 'cast',
    landsMs: 400,
    parts: [
      [0, 180, glow(ice, 8)],
      [80, 1050, storm(ice)],
      [380, 1050, spikes(ice, 4, 24, 9)],
      [100, 950, rain(flying(SPRITES.shard), { count: 8, angle: 60, height: 76 })],
      [200, 1050, rising(SPRITES.snowflake, 6, 'targets')],
    ],
  },

  taunt: atHome([0, 750, waves(lightning, { reach: 50, count: 4, width: 4 })]),
  fortify: atHome(
    [0, 1150, building(SPRITES.tower)],
    [0, 600, dust(34, 'self')],
  ),
  rally: atHome(
    [0, 1000, aura(gold)],
    [0, 1100, stamp(SPRITES.banner, { where: 'self', across: 0.32, up: 0.82, from: [0, 20] })],
    [150, 850, waves(gold, { reach: 44, count: 2 })],
    [100, 1050, rising(SPRITES.star, 5)],
  ),
};

/** In a party somebody else can be the one who is helped. Then light flies to them. */
const LOOKS_FOR_ALLIES: Record<string, Look> = {
  heal_ally: {
    stance: 'cast',
    landsMs: 340,
    parts: [
      ...bolt(gold, 4.6, 130, 340),
      [340, 1140, aura(gold, 'targets')],
      [340, 1240, rising(SPRITES.cross, 8, 'targets')],
      [340, 1240, stamp(SPRITES.heart, { where: 'targets' })],
    ],
  },
};

/** What a weapon is follows from its name. All others are swords: blades, sabres. */
const WEAPON_NAMES: [words: RegExp, kind: WeaponKind][] = [
  [/crossbow/i, 'crossbow'],
  [/bow\b/i, 'bow'],
  [/staff|sceptre/i, 'staff'],
  [/mace/i, 'mace'],
  [/dagger/i, 'dagger'],
];

/** How far short weapons reach in an attack, as a share of the figure. */
const TIPS: Partial<Record<WeaponKind, number>> = { fist: 1, dagger: 1.25, bow: 1, crossbow: 1.28 };

export function weaponKind(weapon?: string): WeaponKind {
  if (!weapon) return 'fist';
  return WEAPON_NAMES.find(([words]) => words.test(weapon))?.[1] ?? 'sword';
}

/** Where a move leaves the figure: the string of a bow, the end of a raised staff or the free hand, the tip of a blade. */
function muzzleOf(stance: Stance, weapon: WeaponKind): Look['muzzle'] {
  if (stance === 'cast') return weapon === 'staff' ? [0.93, 1.1] : [0.74, 0.72];
  if (stance === 'charge') return [TIPS[weapon] ?? 1.43, 0.53];
  return weapon === 'crossbow' ? [1.28, 0.48] : [0.95, 0.48];
}

/** What an unknown move does to the one who makes it. Against a target it looks like an ordinary attack. */
const BOON = atHome([0, 900, aura(gold)]);

/** How the move of a player looks with this weapon in the hand. */
export function playerLook(actionId: string, hasTarget: boolean, weapon?: string): Look {
  const kind = weaponKind(weapon);
  const attacks = WEAPON_LOOKS[kind];
  const look = (hasTarget ? LOOKS_FOR_ALLIES[actionId] : undefined)
    ?? MOVE_LOOKS[actionId] ?? attacks[actionId] ?? (hasTarget ? attacks.normal_attack : BOON);
  return { ...look, muzzle: muzzleOf(look.stance, kind) };
}
