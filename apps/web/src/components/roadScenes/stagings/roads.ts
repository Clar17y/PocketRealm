import { debris } from '../../combat/animations/parts';
import { COLOURS, SPRITES } from '../../combat/animations/sprites.constants';
import {
  after, always, being, drop, dusk, effect, enter, fall, glint, goOn, hero, HERO, hide, hold, hops, inTurn, journey, label, leap, LEFT, move, nod, notes, pan, pose, poses, puff, quake, reachFor, RIGHT, run, say, set, show, smoking, thing, together, toss, tremble, turn, wait, walk, work,
} from '../acts';
import type { Act, Staging } from '../roadScenes.types';
import { coins, coinsFly, heal, hurt, omen, pay, timeWon, treasure } from '../signs';
import { BERRY, SOUP } from '../smallSprites.constants';

/** Scenes that can happen on every road. */

export const shortcut: Staging = {
  cast: {
    hero: hero(),
    sign: thing('signpost', 112),
    pit: thing('pit', 176, { y: -5, density: 0, layer: -5, hasShadow: false }),
    leaves: thing('leaves', 176, { y: -4, hasShadow: false }),
    bandit: being('Bandit Scout', RIGHT),
  },
  always: label('sign', ['SHORTCUT'], 45, 7),
  opening: enter(58),
  ends: {
    take: {
      turns: inTurn(
        walk(HERO, 112, 600),
        hide('leaves', 'bandit'),
        journey(320, 1900, { isRunning: true }),
        together(timeWon(), hops(HERO, 2)),
      ),
      hurt: inTurn(
        walk(HERO, 174, 1300),
        hide('leaves'),
        show('pit'),
        together(effect(debris([SPRITES.leaf], 9, 26), 900, { on: 'pit' }), fall(HERO, 380, { cut: 3 })),
        hurt(),
        wait(200),
        move(HERO, { y: -28 }, 700),
        tremble(HERO, 300),
        leap(HERO, 420, 18, { x: 128, y: 0 }),
        set(HERO, { cut: undefined }),
        wait(400),
      ),
    },
    road: inTurn(
      walk(HERO, RIGHT, 2200),
      walk('bandit', 200, 800),
      say('bandit', 'SIGH...', 1000),
      wait(200),
    ),
  },
};

export const lost_purse: Staging = {
  cast: {
    hero: hero(),
    purse: thing('purse', 128),
    cart: thing('cart', 372, { pose: 'ditch' }),
    carter: being('carter', 318),
    thief: being('Forest Rat', RIGHT, { layer: 5 }),
  },
  always: glint('purse'),
  opening: enter(66),
  ends: {
    keep: inTurn(
      reachFor(98, 400),
      leap('purse', 300, 14, { x: 112, y: 30 }),
      coins('purse'),
      say(HERO, 'AND A LIST:/MORE ROPE'),
    ),
    return: inTurn(
      reachFor(98, 400),
      hold('purse', HERO, 16, 30),
      pose(HERO, 'free'),
      hide('thief'),
      journey(150, 1500),
      together(tremble('cart', 500), tremble(HERO, 500), say('carter', 'HEAVE!', 600)),
      set('cart', { pose: 'whole' }),
      hops('carter', 1),
      drop('purse'),
      leap('purse', 450, 20, { x: 304, y: 26 }),
      pose('carter', 'coins'),
      say('carter', 'I PROMISE.', 900),
      say('carter', 'I PROMISE!', 900),
    ),
    leave: inTurn(
      goOn(2200),
      run('thief', 156, 900),
      wait(250),
      hold('purse', 'thief', 26, 10),
      run('thief', RIGHT, 800),
    ),
  },
};

export const purse_reward: Staging = {
  cast: { hero: hero(), boy: being('errand_boy', LEFT, { looks: 1 }) },
  opening: inTurn(
    together(
      walk(HERO, 148, 1900),
      after(900, run('boy', 88, 1200)),
      after(1100, say('boy', 'MISTER!', 900)),
    ),
    turn(HERO, -1),
    pose('boy', 'pant', 800),
  ),
  ends: {
    gold: inTurn(
      pose('boy', 'purse', 400),
      coins('boy'),
      say('boy', 'COUNTED/TWICE', 1200),
    ),
    advice: inTurn(
      pose('boy', 'purse'),
      hops('boy', 1),
      say('boy', 'THE HUNTERS/SAY...', 1100),
      say('boy', 'IT BITES FROM/THE LEFT', 1300),
      nod(HERO),
      omen(),
    ),
  },
};

export const cart_without_driver: Staging = {
  cast: {
    hero: hero(),
    horse: being('horse', 112, { layer: 5 }),
    cart: thing('cart', 180, { pose: 'ditch' }),
    box: thing('box', 180, { density: 0, layer: 25, y: 30, hasShadow: false }),
    carter: being('carter', 196, { density: 0, layer: -1, pose: 'raise', y: 16, hasShadow: false }),
  },
  opening: inTurn(enter(46), pose('horse', 'look', 500)),
  ends: {
    search: {
      cache: inTurn(
        reachFor(146, 1000),
        together(tremble('cart', 500), say(HERO, 'TURNIPS...', 700)),
        show('box'),
        leap('box', 400, 16, { y: 34 }),
        pose('box', 'open'),
        treasure('box'),
      ),
      hurt: inTurn(
        reachFor(146, 1000),
        tremble('cart', 400),
        show('carter'),
        move('carter', { y: 30 }, 250),
        say('carter', 'THIEF!', 600),
        together(pose('carter', 'hit'), hurt(), walk(HERO, 116, 400, { isBackwards: true })),
        set('carter', { pose: 'raise' }),
        wait(300),
      ),
    },
    mend: inTurn(
      reachFor(146, 1000, 200),
      work('cart', 3),
      together(pose('cart', 'whole'), quake(200, 1)),
      pose(HERO, 'free', 200),
      set('carter', { density: 1, y: 0, x: RIGHT, pose: 'walk', layer: 15, hasShadow: true }),
      run('carter', 190, 700),
      pose('carter', 'coins'),
      coins('carter'),
      wait(200),
    ),
    ride: inTurn(
      set(HERO, { pose: 'free' }),
      walk(HERO, 84, 400),
      leap(HERO, 350, 20, { x: 112, y: 22 }),
      set(HERO, { layer: 4, hasShadow: false }),
      turn('horse', 1),
      hold(HERO, 'horse', -2, 22),
      hide('cart'),
      together(journey(340, 2000, { name: 'horse' }), after(400, say(HERO, 'GIDDYUP!', 800))),
      timeWon(),
      pose('horse', 'look', 400),
    ),
  },
};

/** The cup, and how it is lifted. */
const CUP_TOP = 34;

function shuffle(one: string, other: string, from: number, to: number): Act {
  return together(leap(one, 260, 9, { x: to }), leap(other, 260, -3, { x: from }));
}

const findPea = together(move('left', { y: CUP_TOP + 14 }, 300), nod('man'));

export const three_cups: Staging = {
  cast: {
    hero: hero(),
    man: being('cup_player', 176),
    crate: thing('crate', 146, { layer: 12 }),
    pea: thing('pea', 132, { y: CUP_TOP, layer: 13, hasShadow: false }),
    left: thing('cup', 132, { y: CUP_TOP + 12, layer: 14, hasShadow: false }),
    middle: thing('cup', 146, { y: CUP_TOP, layer: 14, hasShadow: false }),
    right: thing('cup', 160, { y: CUP_TOP, layer: 14, hasShadow: false }),
    thug: being('Bandit Thug', LEFT, { looks: 1, layer: 18 }),
    friend: being('Bandit Grunt', LEFT, { looks: 1, layer: 17 }),
  },
  opening: inTurn(
    enter(74),
    wait(300),
    move('left', { y: CUP_TOP }, 250),
    hide('pea'),
    shuffle('left', 'middle', 132, 146),
    shuffle('left', 'right', 146, 160),
    shuffle('left', 'middle', 160, 132),
    shuffle('middle', 'right', 160, 146),
    pose('man', 'grin', 300),
  ),
  ends: {
    bet: {
      gold: inTurn(
        pay('man'),
        show('pea'),
        findPea,
        pose('man', 'shock', 500),
        coins('man'),
      ),
      nothing: inTurn(
        pay('man'),
        findPea,
        wait(400),
        say(HERO, '?', 800),
        together(hops('man', 2), say('man', 'BAD LUCK!', 1000)),
      ),
    },
    expose: {
      gold: inTurn(
        together(...['left', 'middle', 'right'].map((cup) => leap(cup, 600, 26, { y: 0, spins: 1 }))),
        together(pose('man', 'shock', 700), say(HERO, 'NO PEA!', 900)),
        pose('man', 'purse', 200),
        coins('man'),
      ),
      hurt: inTurn(
        together(...['left', 'middle', 'right'].map((cup) => leap(cup, 600, 26, { y: 0, spins: 1 }))),
        say(HERO, 'NO PEA!', 700),
        together(pose('man', 'grin'), walk('thug', 30, 500), after(150, walk('friend', 8, 500))),
        turn(HERO, -1),
        wait(250),
        together(leap('thug', 250, 8, { x: 44 }), after(150, hurt()), after(150, walk(HERO, 98, 300, { isBackwards: true }))),
        wait(200),
      ),
    },
    walk: inTurn(
      together(goOn(2000), after(900, say('man', 'IT WAS THE/RIGHT ONE!', 1500))),
      pose('man', 'hands', 400),
    ),
  },
};

export const berries: Staging = {
  cast: {
    hero: hero(),
    bush: thing('berry_bush', 186),
    rowan: being('rowan', 142),
  },
  more: ['sack'],
  opening: inTurn(enter(76), say('rowan', 'EDIBLE.', 800), say('rowan', 'TECHNICALLY.', 900)),
  ends: {
    ask: inTurn(
      pose('rowan', 'explain'),
      together(
        dusk(0.45, 2600),
        inTurn(say('rowan', 'MOSS.', 800), say('rowan', 'MORE MOSS.', 900), say('rowan', 'AND MOSS.', 900)),
        after(1500, nod(HERO, 2)),
      ),
      omen('sack'),
    ),
    eat: {
      healed: inTurn(
        set(HERO, { pose: 'free' }),
        toss(BERRY, 'rowan', HERO, 450),
        say(HERO, 'MMH!', 600),
        heal(),
        pose('rowan', 'write'),
        say('rowan', 'INTERESTING.', 1200),
      ),
      hurt: inTurn(
        set(HERO, { pose: 'free' }),
        toss(BERRY, 'rowan', HERO, 450),
        wait(500),
        together(tremble(HERO, 500), set(HERO, { tint: COLOURS.venom })),
        set(HERO, { tint: undefined }),
        hurt(),
        pose('rowan', 'write'),
        say('rowan', 'AH.', 1200),
      ),
    },
    decline: inTurn(
      pose('rowan', 'chew'),
      hops('rowan', 1, 200, 2),
      wait(1000),
      say(HERO, '...?', 900),
      say('rowan', '...', 900),
    ),
  },
};

const BRIDGE = { from: 92, to: 150 };

export const broken_bridge: Staging = {
  cast: {
    hero: hero(),
    near: thing('bridge', 72, { layer: 1, hasShadow: false }),
    far: thing('bridge', 170, { looks: 1, layer: 1, hasShadow: false }),
    planks: thing('plank', 121, { y: 3, layer: 2, density: 0, hasShadow: false }),
    sheep: being('sheep', 186, { y: 6 }),
  },
  always: always((stage) => { stage.gap = BRIDGE; }),
  opening: inTurn(enter(56), pose('sheep', 'look', 400)),
  ends: {
    jump: {
      turns: inTurn(
        walk(HERO, 22, 600, { isBackwards: true }),
        wait(200),
        run(HERO, 84, 480),
        leap(HERO, 620, 34, { x: 158 }),
        puff(HERO, 250, 10),
        together(timeWon(), hops('sheep', 2)),
      ),
      hurt: inTurn(
        walk(HERO, 22, 600, { isBackwards: true }),
        wait(200),
        run(HERO, 84, 480),
        leap(HERO, 420, 26, { x: 122 }),
        together(say(HERO, 'AAAAH', 600), move(HERO, { y: -90, angle: 50 }, 600, 'in')),
        hurt(),
        wait(300),
        pose('sheep', 'look', 300),
        set(HERO, { x: 90, angle: 0, pose: 'free' }),
        move(HERO, { y: 0 }, 900),
      ),
    },
    mend: inTurn(
      reachFor(70, 300, 100),
      show('planks'),
      work('planks', 3, 320),
      pose(HERO, 'stand'),
      together(walk('sheep', 30, 1900), coinsFromCarts()),
      wait(200),
    ),
    ford: inTurn(
      walk(HERO, LEFT, 1100),
      dusk(0.35, 600),
      set(HERO, { x: RIGHT }),
      walk(HERO, 214, 700),
      together(pose('sheep', 'stand'), turn('sheep', 1)),
      say(HERO, 'HOW...?', 1100),
    ),
  },
};

/** Who crosses the bridge pays, unseen, on the other side. */
function coinsFromCarts(): Act {
  return after(500, coins('far'));
}

export const campfire: Staging = {
  cast: {
    hero: hero(),
    fire: thing('embers', 134),
    smoke: thing('nothing', 134, { y: 26 }),
    blanket: thing('blanket', 184),
    traveller: being('traveller', RIGHT, { layer: 15 }),
  },
  always: smoking('smoke'),
  opening: inTurn(enter(74), say(HERO, 'HELLO?', 900)),
  ends: {
    rest: inTurn(
      set(HERO, { pose: 'free' }),
      walk(HERO, 88, 250),
      pose(HERO, 'sit', 500),
      together(toss(SOUP, 'fire', HERO, 400), after(300, say(HERO, 'GOOD SOUP', 900))),
      heal(),
      coinsFly(HERO, 'blanket', 1, 500),
      omen(),
    ),
    search: {
      gold: inTurn(
        reachFor(160, 900),
        together(tremble('blanket', 500), wait(500)),
        coins('blanket'),
      ),
      hurt: inTurn(
        reachFor(160, 900),
        together(walk('traveller', 212, 500), say('traveller', 'MY BOOT!', 700)),
        together(pose('traveller', 'hit'), hurt(), walk(HERO, 132, 300, { isBackwards: true })),
        pose('traveller', 'raise', 300),
      ),
    },
    on: inTurn(
      set('traveller', { x: 330, pose: 'raise' }),
      journey(170, 1900),
      together(walk('traveller', 270, 500), turn(HERO, 1)),
      say(HERO, 'ONE BOOT...', 1300),
    ),
  },
};

export const singing_lessons: Staging = {
  cast: {
    hero: hero(),
    singer: being('singer', 150),
    wolf: being('Forest Wolf', 214, { density: 0, layer: 5 }),
    bat: being('Cave Bat', 200, { density: 0, y: 60, scale: 0.5 }),
  },
  opening: inTurn(
    enter(76),
    together(poses('singer', ['sing1', 'sing2'], 600), notes('singer', 1400)),
  ),
  ends: {
    learn: inTurn(
      pay('singer'),
      show('wolf', 'bat'),
      together(
        poses('singer', ['sing1', 'sing2', 'sing1', 'listen'], 550),
        notes('singer', 2200),
        notes(HERO, 2200),
        after(300, say(HERO, 'LAAA', 900)),
        after(700, run('wolf', RIGHT, 700)),
        after(900, move('bat', { x: RIGHT, y: 80 }, 800)),
      ),
      omen(),
    ),
    duet: {
      gold: inTurn(
        together(
          poses('singer', ['sing1', 'sing2', 'sing1', 'sing2'], 450),
          notes('singer', 1900),
          notes(HERO, 1900),
          after(200, say(HERO, 'LAAA', 900)),
        ),
        pose('singer', 'listen'),
        coins('bat'),
      ),
      effect: inTurn(
        together(
          poses('singer', ['sing1', 'sing2', 'sing1'], 500),
          notes('singer', 1500),
          notes(HERO, 1500),
        ),
        pose('singer', 'listen'),
        dusk(0.55, 400),
        show('wolf'),
        together(quake(300, 1), say('wolf', 'AWOOO!', 1000)),
        omen(),
      ),
    },
    flee: inTurn(
      pose('singer', 'call'),
      together(
        run(HERO, RIGHT, 1300),
        after(600, notes('singer', 1900)),
        after(600, say('singer', 'EVERYONE HAS/APPOINTMENTS!', 1700)),
      ),
    ),
  },
};
