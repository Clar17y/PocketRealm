import type { Look } from './animations.types';
import {
  aura, burst, claws, cloud, debris, dome, dust, flames, flying, glow, jaws, orb, rain, rings, ripples, rising,
  roots, shot, sparks, spikes, stab, stamp, stream, stuck, swing, thunder, tornado, waves, web,
} from './parts';
import type { Ramp, Sprite } from './pixelCanvas';
import { COLOURS, SPRITES } from './sprites.constants';

const { steel, fire, ice, arcane, shadow, venom, gold, blood, earth, nature, water, smoke, lightning, wood } = COLOURS;
const STONES = [SPRITES.rock, SPRITES.pebble];
const DROPS = [SPRITES.drop];
const LANDS_MS = 140;
const BOLT_LANDS_MS = 320;

type Parts = Look['parts'];
/** The same attack, ordinary and strong. */
type Attack = (isStrong: boolean) => Look;

function strike(landsMs: number, parts: Parts): Look {
  return { stance: 'charge', landsMs, parts };
}

function spell(landsMs: number, parts: Parts): Look {
  return { stance: 'cast', landsMs, parts };
}

function atHome(...parts: Parts): Look {
  return { stance: 'stay', landsMs: 0, parts };
}

function bite(colours: Ramp = blood, ...more: Parts): Attack {
  return (isStrong) => strike(LANDS_MS + 40, [
    [40, 420, jaws(wood, isStrong ? 40 : 28)],
    [180, 420, sparks(colours, isStrong ? 20 : 10, isStrong ? 26 : 16)],
    ...(isStrong ? [[180, 620, debris(DROPS, 6, 22, { up: 0.4 })] as Parts[number]] : []),
    ...more,
  ]);
}

function claw(colours: Ramp = steel): Attack {
  return (isStrong) => strike(LANDS_MS, [
    [50, 400, claws(colours, isStrong ? 4 : 3, isStrong ? 44 : 32, isStrong ? 7 : 5)],
    ...(isStrong ? [[140, 600, debris(DROPS, 6, 24, { up: 0.4 })] as Parts[number]] : []),
  ]);
}

function slash(colours: Ramp = steel, ...more: Parts): Attack {
  return (isStrong) => strike(isStrong ? 180 : LANDS_MS, [
    [60, isStrong ? 400 : 310, swing(colours, isStrong ? { width: 12, radius: 34, arc: [-165, 70] } : {})],
    [isStrong ? 180 : LANDS_MS, 430, burst(isStrong ? gold : colours, isStrong ? 17 : 9)],
    [isStrong ? 180 : LANDS_MS, 520, sparks(colours, isStrong ? 18 : 9, isStrong ? 28 : 16)],
    ...more,
  ]);
}

function thrust(colours: Ramp = steel): Attack {
  return (isStrong) => strike(150, [
    [50, 360, stab(colours, isStrong ? 11 : 6, isStrong ? 54 : 42)],
    [150, 400, burst(isStrong ? gold : colours, isStrong ? 17 : 10)],
    [150, 480, sparks(colours, isStrong ? 18 : 9, isStrong ? 28 : 16)],
  ]);
}

/** Fists of stone, roots as thick as trees, a tail. */
function smash(colours: Ramp = earth): Attack {
  return (isStrong) => (isStrong ? {
    ...strike(200, [
      // The ground shakes even if the fist misses.
      [200, 760, dust(38, 'targets')],
      [200, 620, ripples(colours, 12, 48, { where: 'targets' })],
      [200, 460, burst(gold, 20)],
      [200, 820, debris(STONES, 9, 36, { height: 30 })],
    ]),
    isQuake: true,
  } : strike(150, [
    [150, 380, burst(gold, 13)],
    [150, 560, dust(22, 'targets')],
    [150, 560, debris([SPRITES.pebble], 4, 18)],
  ]));
}

function bolt(colours: Ramp, ...more: Parts): Attack {
  return (isStrong) => {
    const landsMs = BOLT_LANDS_MS + (isStrong ? 80 : 0);
    return spell(landsMs, [
      [0, landsMs - 180, glow(colours, isStrong ? 9 : 5)],
      [landsMs - 200, landsMs, shot(orb(colours, isStrong ? 7 : 4))],
      isStrong ? [landsMs, landsMs + 440, cloud(colours, 22)] : [landsMs, landsMs + 220, burst(colours, 12)],
      [landsMs, landsMs + 340, sparks(colours, isStrong ? 22 : 12, isStrong ? 32 : 18)],
      ...(isStrong ? [[landsMs, landsMs + 320, rings(colours, 8, 34, { where: 'hits' })] as Parts[number]] : []),
      ...more,
    ]);
  };
}

/** An arrow, a knife, a splinter: several of them when it is a strong attack. */
function missile(sprite: Sprite, trail: Ramp = steel): Attack {
  return (isStrong) => ({
    stance: 'aim',
    landsMs: 260,
    parts: [
      ...(isStrong ? [-12, 12, 0] : [0]).flatMap((aside): Parts => [
        [90, 260, shot(flying(sprite), { trail, trailWidth: isStrong ? 5 : 2, aside })],
        [260, 620, stuck(sprite, { aside })],
      ]),
      [260, 460, burst(trail, isStrong ? 14 : 8)],
      [260, 540, sparks(trail, isStrong ? 16 : 8, isStrong ? 26 : 15)],
    ],
  });
}

const wail = (colours: Ramp): Look => spell(260, [
  [0, 750, waves(colours, { reach: 64, count: 4, width: 3, up: 0.62 })],
  [260, 560, sparks(colours, 12, 22)],
]);
const acid: Parts = [
  [BOLT_LANDS_MS, 900, cloud(venom.slice(1), 20, { drift: 8 })],
  [BOLT_LANDS_MS, 860, debris([SPRITES.venomDrop], 8, 26, { up: 0.4 })],
];

/** What a monster does with its special moves, by words in their names. The first that fits counts. */
const SPELLS: [words: RegExp, look: Look][] = [
  [/web|cocoon|silk/, spell(BOLT_LANDS_MS, [
    [110, BOLT_LANDS_MS, shot(orb(steel, 4))],
    [BOLT_LANDS_MS, 1050, web(steel)],
  ])],
  [/venom(ous)? (bite|strike|rupture)/, bite(venom, [180, 760, cloud(venom.slice(1), 17, { drift: 8 })])(true)],
  [/venom|poison|acid|blight/, bolt(venom, ...acid)(false)],
  [/thorn shot/, missile(SPRITES.leaf, nature)(true)],
  [/tentacle|grapple|constrict|chains/, spell(220, [
    [60, 900, roots(shadow)],
    [220, 480, sparks(shadow, 14, 24)],
  ])],
  [/root|vine|thorn|cage|nature/, spell(220, [
    [0, 500, dust(28, 'targets')],
    [60, 900, roots(nature)],
    [220, 620, debris([SPRITES.leaf], 6, 26, { height: 24 })],
  ])],
  [/howl|screech|fear|confusion|charm|resonance|madness/, wail(shadow)],
  [/crystal|gem|diamond|prism|shard|shatter(?!ing)/, spell(340, [
    [0, 200, glow(arcane, 8)],
    [80, 620, rain(flying(SPRITES.crystal), { count: 9, angle: 58, height: 84, up: 0.35 })],
    [300, 950, spikes(arcane, 4, 30, 10)],
    [340, 700, sparks(arcane, 18, 30)],
  ])],
  [/smoke|trick/, spell(200, [
    [60, 200, shot(flying(SPRITES.rock))],
    [200, 1050, cloud(smoke, 32, { drift: 12 })],
  ])],
  [/bomb/, spell(360, [
    [80, 360, shot(flying(SPRITES.rock), { trail: smoke })],
    [360, 840, cloud(fire, 27)],
    [360, 760, ripples(fire, 12, 46)],
    [360, 860, debris(STONES, 7, 34, { up: 0.4, height: 24 })],
  ])],
  [/fire|flame|overload|ritual/, bolt(fire, [400, 950, flames(fire, 34)])(true)],
  [/lightning|static/, spell(260, [
    [0, 200, glow(lightning, 8)],
    [160, 560, thunder(lightning, 'muzzle')],
    [260, 540, burst(lightning, 18)],
  ])],
  [/curse|hex|weaken|wither|aura/, spell(320, [
    [0, 200, glow(shadow, 7)],
    [140, 900, cloud(shadow.slice(1), 26, { where: 'targets', drift: -12 })],
    [320, 900, ripples(shadow, 30, 8, { where: 'targets', count: 3 })],
  ])],
  [/quake|pound|tremor|slam|collapse|shockwave|crush|shatter/, smash()(true)],
  [/tsunami|tidal|water|wave/, spell(300, [
    [60, 300, shot(orb(water, 8), { trail: water, trailWidth: 12 })],
    [300, 780, cloud(water, 26, { drift: -8 })],
    [300, 760, ripples(water, 14, 52)],
    [300, 760, sparks(water, 24, 34, { gravity: 30 })],
  ])],
  [/gust|wind|tempest/, spell(260, [
    [0, 760, tornado(steel, 'targets')],
    [260, 560, sparks(steel, 16, 28)],
  ])],
  [/kni(fe|ves)/, missile(SPRITES.knife)(true)],
  [/drain|devour|consume|harvest/, spell(260, [
    [0, 260, rings(blood, 28, 6, { where: 'targets', count: 2 })],
    [200, 950, stream(blood)],
    [260, 560, cloud(shadow.slice(1), 16)],
  ])],
  [/trident|impale|backstab|charge|pounce|lunge|ambush|bash/, thrust()(true)],
  [/bite|jaws|swallow|roll|swarm/, bite()(true)],
  [/mark|death|execut|cataclysm/, spell(340, [
    [0, 180, glow(shadow, 8)],
    [140, 340, shot(orb(shadow, 6))],
    [340, 900, cloud(shadow.slice(1), 28)],
    [340, 1050, stamp(SPRITES.skull, { up: 0.58, from: [0, 12] })],
  ])],
  [/arcane|lance|spike|beam|sparkle|fae/, bolt(arcane)(true)],
  [/shadow|void|necro|dark|soul|ghost|wrath/, bolt(shadow.slice(1))(true)],
  [/tongue|whip|lash/, strike(170, [
    [40, 420, stab(blood, 7, 60)],
    [170, 400, burst(blood, 12)],
  ])],
  [/maul|talon|claw|frenzy|fury/, claw(blood)(true)],
  [/gold/, slash(gold)(true)],
  [/cleave|slash|blade|strike|blow/, slash(blood)(true)],
];

/** A move without a target: the monster helps itself. */
const BOONS: [words: RegExp, look: Look][] = [
  [/heal|regenerat|blessing/, atHome([0, 900, aura(nature)], [0, 1000, rising(SPRITES.cross, 10)])],
  [/shield|harden|shell|ward|guard|defend/, atHome([0, 950, dome(gold)])],
  [/submerge|burrow/, atHome([0, 900, dust(40, 'self')], [0, 700, debris(STONES, 7, 30, { where: 'self' })])],
  [/summon|raise/, atHome([0, 900, cloud(shadow.slice(1), 30, { where: 'self', up: 0.3 })], [0, 900, aura(shadow)])],
  [/howl|screech|\bcry|whip/, atHome([0, 800, waves(blood, { up: 0.62 })], [0, 900, aura(blood)])],
  [/frenzy|enrage|fury/, atHome([0, 1000, flames(fire, 48, 'self')], [0, 900, aura(blood)])],
];
const BOON = atHome([0, 900, aura(blood)], [0, 900, rising(SPRITES.star, 5)]);

/** How a monster attacks, by words in its name. The first that fits counts. */
const PHYSICAL: [words: RegExp, attack: Attack][] = [
  [/archer/, missile(SPRITES.arrow)],
  [/thrower/, missile(SPRITES.knife)],
  [/golem|treant|blight|construct|overlord|ooze|horror|beetle|warden/, smash()],
  [/boar|naga/, thrust(steel)],
  [/thorn|vine/, thrust(nature)],
  [/harpy|zombie|villager/, claw()],
  [/bandit|goblin|knight|skelet|sailor|chief/, slash()],
  [/rat|mouse|spider|wolf|coyote|warg|alpha|snarler|fenris|bat|snake|viper|hydra|croc|toad|crawler|lurker|burrow|wyrm/, bite()],
  [/web|brood|stalker/, bite()],
];
const MAGICAL: [words: RegExp, attack: Attack][] = [
  [/shaman/, bolt(fire)],
  [/spitter|brood|spore|rot/, bolt(venom)],
  [/sprite|dryad|fairy|pixie|fae/, bolt(nature)],
  [/storm/, bolt(lightning)],
  [/harpy/, bolt(steel)],
  [/naga/, bolt(water)],
  [/crystal|shard|wisp/, bolt(ice)],
  [/spirit|wraith|witch|coven|lich|hag|shadow|spectral|abomination/, bolt(shadow.slice(1))],
];

function findIn<T>(list: [words: RegExp, found: T][], text: string): T | undefined {
  return list.find(([words]) => words.test(text))?.[1];
}

export interface MonsterMove {
  monsterName: string;
  moveId: string;
  /** The name of the move, as the player reads it. */
  label: string;
  hasTarget: boolean;
}

/** Ordinary moves follow from the monster, all others from their own name. */
export function monsterLook({ monsterName, moveId, label, hasTarget }: MonsterMove): Look {
  const name = monsterName.toLowerCase();
  const words = label.toLowerCase();
  if (!hasTarget) return findIn(BOONS, words) ?? BOON;

  const isOrdinary = /^(trash|boss)_.*(attack|blow|burst)$/.test(moveId);
  const special = isOrdinary ? undefined : findIn(SPELLS, words);
  if (special) return special;

  const isStrong = !/_attack$/.test(moveId);
  return moveId.includes('magic')
    ? (findIn(MAGICAL, name) ?? bolt(arcane))(isStrong)
    : (findIn(PHYSICAL, name) ?? claw())(isStrong);
}
