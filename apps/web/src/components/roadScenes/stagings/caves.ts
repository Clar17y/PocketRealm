import { burst, claws, debris, flames, rings, waves } from '../../combat/animations/parts';
import { COLOURS, SPRITES } from '../../combat/animations/sprites.constants';
import {
  after, always, being, bob, burning, drop, effect, enter, fire, flood, glint, goOn, hero, HERO, hide, hold, hops, inTurn, journey, label, leap, LEFT, move, nod, notes, pose, poses, puff, quake, reachFor, RIGHT, run, say, set, show, smoking, strike, thing, together, toss, tremble, turn, wait, walk, work,
} from '../acts';
import type { Act, Staging } from '../roadScenes.types';
import { camp, coins, heal, hurt, omen, pay, thrownBack, timeWon, treasure } from '../signs';
import { GEAR, LETTER, SPARK } from '../smallSprites.constants';

/** Scenes in the caves, the mines and the caverns of crystal. */

export const goblin_toll: Staging = {
  cast: {
    hero: hero(),
    goblin: being('Goblin', 142, { y: 6, layer: 5 }),
    clerk: being('goblin_clerk', 196, { layer: 14 }),
    barrel: thing('barrel', 128, { layer: 12 }),
    other: thing('barrel', 178, { layer: 12 }),
    plank: thing('plank', 153, { y: 26, layer: 13, hasShadow: false }),
    sign: thing('board', 104, { layer: 13 }),
  },
  more: ['Goblin Warrior'],
  always: label('sign', ['TOL'], 17),
  opening: inTurn(enter(58), say('goblin', 'GOLD.', 800), nod('clerk', 2)),
  ends: {
    pay: inTurn(
      pay('goblin'),
      pose('clerk', 'stamp', 200),
      leap('clerk', 350, 12, { x: 112 }),
      together(effect(burst(COLOURS.ice, 10), 300), say('clerk', 'STAMPED!', 900)),
      pose('clerk', 'nod'),
      // It opens like a gate.
      move('plank', { x: 168, y: 50, angle: 65 }, 400),
      together(hops('goblin', 2), hops('clerk', 2)),
      omen('Goblin Warrior'),
    ),
    permit: {
      gold: inTurn(
        say(HERO, 'PERMIT?', 900),
        pose('clerk', 'panic'),
        together(
          tremble('clerk', 1000),
          toss(LETTER, 'clerk', 'sign', 800, 40),
          after(250, toss(LETTER, 'clerk', HERO, 800, 50)),
          say('goblin', 'UM...', 1000),
        ),
        coins('goblin'),
        say('goblin', 'FORGET IT!', 1000),
      ),
      hurt: inTurn(
        say(HERO, 'PERMIT?', 900),
        say('goblin', 'OH, WE DO.', 900),
        pose('clerk', 'club'),
        leap('clerk', 350, 24, { x: 92 }),
        together(hurt(), walk(HERO, 40, 300, { isBackwards: true })),
        say('clerk', 'PERMIT!', 900),
      ),
    },
    step: inTurn(
      walk(HERO, 84, 350),
      set(HERO, { layer: 30 }),
      leap(HERO, 800, 42, { x: 206 }),
      together(turn('goblin', 1), turn('clerk', -1)),
      wait(500),
      together(goOn(700), say('goblin', '?', 900)),
      say('clerk', '!', 700),
    ),
  },
};

export const art_criticism: Staging = {
  cast: {
    hero: hero(),
    wall: thing('painting', 172, { y: 12, layer: -5, hasShadow: false }),
    painter: being('goblin_painter', 138),
    model: being('Goblin Archer', RIGHT, { layer: 6 }),
    guard: being('Goblin Warrior', RIGHT, { layer: 5 }),
    wood: thing('embers', 306),
    fire: fire(306),
    chief: being('Goblin Chieftain', 270, { looks: 1 }),
    miner: being('Goblin Miner', 346),
  },
  more: ['Goblin'],
  always: burning('fire'),
  opening: inTurn(enter(66), hops('painter', 2, 300, 2)),
  ends: {
    buy: inTurn(
      pay('painter'),
      pose('painter', 'proud'),
      hops('painter', 2),
      together(walk('guard', 206, 700), after(200, walk('model', 176, 700))),
      say('painter', 'DON\'T MOVE!', 1000),
      omen('Goblin'),
    ),
    correct: {
      camp: inTurn(
        together(walk('painter', 110, 400), pose('painter', 'shy')),
        set(HERO, { layer: 8 }),
        reachFor(138, 700, 700, effect(debris([SPARK], 6, 14), 600, { on: 'wall' })),
        together(pose('wall', 'better'), effect(burst(COLOURS.gold, 20), 400, { on: 'wall' })),
        pose('painter', 'proud', 300),
        say('painter', 'AND HERE/WE LIVE', 1100),
        camp(190, 'chief', 'miner'),
      ),
      hurt: inTurn(
        reachFor(98, 400, 500),
        pose('painter', 'angry'),
        say('painter', 'PHILISTINE!', 800),
        leap('painter', 300, 16, { x: 116 }),
        together(hurt(), walk(HERO, 62, 300, { isBackwards: true })),
        wait(200),
      ),
    },
    admire: inTurn(
      say(HERO, 'NICE COLOURS', 1100),
      pose('painter', 'shy'),
      together(notes('painter', 2200, '♥', COLOURS.blood), after(900, hops('painter', 2, 300, 2))),
    ),
  },
};

const BATS = ['bat 1', 'bat 2', 'bat 3', 'bat 4', 'bat 5'];

export const echo: Staging = {
  cast: {
    hero: hero(),
    cave: thing('nothing', 196, { y: 46, hasShadow: false }),
    box: thing('box', 176, { density: 0 }),
    stone: thing('slab', 176, { layer: 5 }),
    ...Object.fromEntries(BATS.map((name, index) => [name, being(index % 2 ? 'Cave Bat' : 'Vampire Bat', 60 + index * 40, { y: 116, scale: index % 2 ? 1 : 0.5, hasShadow: false, density: 0 })])),
  },
  more: ['Cave Bat'],
  opening: inTurn(
    enter(74),
    together(say(HERO, 'HELLO!', 800), effect(waves(COLOURS.smoke, { reach: 60 }), 900)),
    say('cave', 'YES?', 1100),
  ),
  ends: {
    treasure: {
      cache: inTurn(
        say(HERO, 'THE TREASURE?', 900),
        say('cave', 'THIRD ON/THE LEFT...', 1300),
        reachFor(144, 800, 500, tremble('stone', 500)),
        together(move('stone', { x: 204, y: 3, angle: 12 }, 300), show('box')),
        pose('box', 'open'),
        treasure('box'),
      ),
      effect: inTurn(
        say(HERO, 'THE TREASURE?', 900),
        together(say('cave', 'TREASURE?!', 1200), quake(900, 2), effect(rings(COLOURS.smoke, 8, 90, { count: 3 }), 1100, { on: 'cave' })),
        show(...BATS),
        together(
          ...BATS.map((name, index) => inTurn(
            wait(index * 90),
            move(name, { y: 40 + (index % 3) * 14 }, 500, 'out'),
            move(name, { x: index % 2 ? RIGHT : LEFT, y: 70 }, 800, 'in'),
          )),
          after(300, pose(HERO, 'guard', 1200)),
        ),
        omen('Cave Bat'),
      ),
    },
    way: inTurn(
      say(HERO, 'AND THE WAY?', 900),
      say('cave', 'LEFT, LEFT,/MIND THE STEP', 1300),
      together(journey(200, 1600, { isRunning: true }), after(900, say(HERO, 'OOPS', 500))),
      timeWon(),
      set('cave', { x: 390 }),
      say(HERO, 'THANK YOU!', 800),
      say('cave', 'HM.', 900),
    ),
    quiet: inTurn(
      walk(HERO, LEFT, 2600, { isBackwards: true }),
      say('cave', 'RUDE.', 1200),
    ),
  },
};

const liftBeam = move('beam', { y: 12, angle: -10 }, 450);
const dropBeam = inTurn(move('beam', { y: 0, angle: 0 }, 200, 'in'), together(quake(250, 1), puff('beam', 500, 22)));

export const ledger: Staging = {
  cast: {
    hero: hero(),
    beam: thing('beam', 152, { layer: 12 }),
    book: thing('book', 158, { layer: 13 }),
    boy: being('errand_boy', RIGHT, { layer: 15 }),
  },
  more: ['resource:Iron Ore'],
  always: glint('book', 1800, 6),
  opening: enter(70),
  ends: {
    bram: inTurn(
      takeBook(),
      say(HERO, 'DEAR BRAM...', 1000),
      hide('book'),
      run('boy', 154, 900),
      pose('boy', 'purse', 200),
      coins('boy'),
      say('boy', 'DON\'T ASK.', 1100),
    ),
    plans: inTurn(
      takeBook(),
      pose('book', 'open', 400),
      nod(HERO, 2),
      say(HERO, 'AHA!', 900),
      omen('resource:Iron Ore'),
    ),
    back: inTurn(
      takeBook(),
      pose('book', 'open', 500),
      pose('book', 'shut', 200),
      together(pose(HERO, 'reach'), liftBeam),
      drop('book'),
      set('book', { layer: 5 }),
      leap('book', 300, 6, { x: 158, y: 0 }),
      pose(HERO, 'free'),
      dropBeam,
      goOn(1600),
    ),
  },
};

function takeBook(): Act {
  return inTurn(
    reachFor(116, 500, 450, liftBeam),
    hold('book', HERO, 18, 30),
    set('book', { layer: 25 }),
    dropBeam,
  );
}

export const knocking: Staging = {
  cast: {
    hero: hero(),
    rocks: thing('rockfall', 178),
    /** Hidden, he is silent. */
    knocker: thing('nothing', 178, { y: 30, hasShadow: false }),
    frame: thing('frame', 178, { y: 90, layer: 2, hasShadow: false }),
    pickaxe: thing('pickaxe', 0, { density: 0, layer: 25, hasShadow: false }),
    miner: being('miner', 176, { density: 0, layer: 5 }),
    crawler: being('Rock Crawler', 176, { density: 0, layer: 5 }),
    lurker: being('Cave Lurker', 186, { density: 0, layer: 4 }),
  },
  always: always((stage, ms) => {
    const beat = ms % 2600;
    const own = beat % 330;
    if (beat > 990) return;
    stage.behind.push((canvas, { middleOf, stage: { actors } }) => {
      if (actors.knocker.density === 0) return;
      if (own < 90) actors.rocks.x += 1;
      stage.inFront.push(() => canvas.ring(middleOf('knocker'), 6 + own / 14, 1, COLOURS.smoke, Math.max(0, 0.7 - own / 480)));
    });
  }),
  opening: inTurn(enter(84), say('rocks', 'KNOCK KNOCK KNOCK', 1100)),
  ends: {
    dig: {
      gold: inTurn(
        dig(4),
        ...minerComesOut(),
      ),
      hurt: inTurn(
        dig(4),
        show('crawler', 'lurker'),
        leap('crawler', 320, 18, { x: 150 }),
        together(effect(claws(COLOURS.earth), 350, { by: 'crawler' }), after(80, hurt()), after(80, walk(HERO, 84, 350, { isBackwards: true }))),
        together(walk('lurker', 196, 500), camp(0, 'crawler', 'lurker')),
      ),
    },
    brace: inTurn(
      move('frame', { y: 0 }, 400, 'in'),
      together(quake(250, 2), puff('frame', 500, 26)),
      dig(3),
      ...minerComesOut(),
    ),
    leave: inTurn(
      goOn(1900),
      hide('knocker'),
      say('rocks', '...', 1200),
    ),
  },
};

function dig(times: number): Act {
  return inTurn(
    set(HERO, { pose: 'free' }),
    show('pickaxe'),
    hold('pickaxe', HERO, 22, 22),
    walk(HERO, 128, 500),
    together(work('rocks', times), effect(debris([SPRITES.rock, SPRITES.pebble], 8, 30), times * 380, { on: 'rocks' })),
    hide('pickaxe', 'knocker'),
    pose('rocks', 'open'),
    together(quake(300, 2), puff('rocks', 700, 30)),
    pose(HERO, 'stand'),
  );
}

function minerComesOut(): Act[] {
  return [
    show('miner'),
    leap('miner', 300, 10, { x: 166 }),
    together(say('miner', 'AIR!', 800), hops('miner', 2)),
    pose('miner', 'gold'),
    coins('miner'),
    say('miner', 'I INSIST!', 900),
  ];
}

const BROKEN = ['OUT OF', 'ORDER'];

export const out_of_order: Staging = {
  cast: {
    hero: hero(),
    golem: being('worn_golem', 158),
    sign: thing('board', 0, { density: 0, layer: 30, hasShadow: false }),
    box: thing('box', 158, { density: 0 }),
  },
  more: ['Iron Golem'],
  always: together(
    label('golem', BROKEN, 24, { x: -5, inPoses: ['sit'], hasBoard: true }),
    label('golem', BROKEN, 24, { x: -2, inPoses: ['finger'], hasBoard: true }),
    label('sign', BROKEN, 21, { hasBoard: true }),
  ),
  opening: inTurn(enter(72), pose('golem', 'finger', 900)),
  ends: {
    mend: inTurn(
      reachFor(112, 500, 100),
      work('golem', 3),
      pose('golem', 'stand'),
      together(quake(250, 1), hops('golem', 1)),
      turn('golem', 1),
      leap(HERO, 400, 20, { x: 150, y: 38 }),
      set(HERO, { pose: 'sit', hasShadow: false }),
      hold(HERO, 'golem', -8, 38),
      together(journey(240, 2200, { name: 'golem' }), after(900, timeWon())),
      drop(HERO),
      set(HERO, { pose: 'free', hasShadow: true }),
      leap(HERO, 350, 10, { x: 352, y: 0 }),
      turn(HERO, 1),
      show('sign'),
      hold('sign', HERO, 2, 18),
      omen('Iron Golem'),
    ),
    strip: {
      cache: inTurn(
        reachFor(112, 500, 200),
        together(
          work('golem', 3),
          effect(debris([GEAR], 9, 30), 1100, { on: 'golem' }),
          after(700, move('golem', { density: 0 }, 400)),
        ),
        puff('golem', 600, 28),
        show('box'),
        pose('box', 'open'),
        treasure('box'),
      ),
      hurt: inTurn(
        reachFor(112, 500, 200),
        work('golem', 2),
        pose('golem', 'angry'),
        together(tremble('golem', 400), quake(400, 1), say('golem', 'NOT OFF.', 800)),
        leap('golem', 260, 8, { x: 138 }),
        thrownBack(-50),
        omen('Iron Golem'),
      ),
    },
    nod: inTurn(
      nod(HERO),
      wait(200),
      pose('golem', 'finger', 800),
      together(goOn(2000), after(1100, pose('golem', 'sit'))),
    ),
  },
};

export const humming_crystal: Staging = {
  cast: {
    hero: hero(),
    crystal: thing('great_crystal', 168, { layer: -3 }),
    pickaxe: thing('pickaxe', 0, { density: 0, layer: 25, hasShadow: false }),
    box: thing('box', 168, { density: 0, layer: 5 }),
  },
  more: ['resource:Mithril Ore'],
  always: always((stage, ms) => {
    effect(rings(COLOURS.arcane, 10, 46, { where: 'self', width: 2 }), 1500, { on: 'crystal', isBehind: true }).run(stage, ms % 1900);
  }),
  opening: inTurn(enter(74), say('crystal', 'HMMMM', 1200)),
  ends: {
    sing: inTurn(
      together(
        notes(HERO, 2600, '♪', COLOURS.ice),
        notes('crystal', 2600, '♪', COLOURS.arcane),
        say(HERO, 'HMMMM', 900),
        after(1300, say(HERO, 'HMM-HM!', 900)),
      ),
      effect(rings(COLOURS.ice, 20, 130, { count: 3, width: 3 }), 1100, { on: 'crystal' }),
      omen('resource:Mithril Ore'),
    ),
    strike: {
      cache: inTurn(
        strike('crystal', COLOURS.arcane),
        together(
          effect(debris([SPRITES.crystal, SPRITES.shard], 11, 40, { up: 0.4, height: 40 }), 1000, { on: 'crystal' }),
          quake(500, 2),
          say('crystal', 'AAAAH!', 800),
        ),
        show('box'),
        leap('box', 400, 16, { x: 140 }),
        pose('box', 'open'),
        treasure('box'),
      ),
      hurt: inTurn(
        strike('crystal', COLOURS.arcane),
        together(
          effect(rings(COLOURS.arcane, 10, 110, { count: 2, width: 4 }), 700, { on: 'crystal' }),
          say('crystal', 'HMM!!', 800),
          after(250, thrownBack(-46)),
        ),
        wait(300),
      ),
    },
    listen: inTurn(
      set(HERO, { pose: 'free' }),
      walk(HERO, 96, 300),
      set(HERO, { pose: 'sit' }),
      together(notes('crystal', 2000, '♪', COLOURS.arcane), after(500, say(HERO, 'ZZZ', 1300))),
      heal(),
    ),
  },
};

export const freezing_flame: Staging = {
  cast: {
    hero: hero(),
    flame: being('little_flame', 152, { y: 4 }),
    firewood: thing('firewood', 0, { density: 0, layer: 15, hasShadow: false }),
    sleeve: thing('nothing', 0, { density: 0, hasShadow: false }),
    buyer: thing('nothing', RIGHT, { y: 30, hasShadow: false }),
  },
  more: ['Shard Elemental'],
  always: together(
    smoking('sleeve'),
    always((stage, ms) => {
      const { flame } = stage.actors;
      if (flame.pose === 'shiver') flame.x += Math.sin(ms / 30) > 0 ? 1 : 0;
      stage.behind.push((canvas, { middleOf, stage: { actors } }) => {
        if (actors.flame.density < 1 || actors.flame.heldBy) return;
        const light = actors.flame.pose === 'happy' ? COLOURS.fire : COLOURS.ice;
        canvas.disc(middleOf('flame'), 24 + Math.sin(ms / 220) * 2, light[2], 0.25);
      });
    }),
  ),
  opening: inTurn(
    enter(74),
    pose('flame', 'sneeze', 250),
    together(say('flame', 'ACHOO!', 700), toss(SPARK, 'flame', HERO, 500, 8)),
    show('sleeve'),
    hold('sleeve', HERO, 12, 32),
    pose('flame', 'shiver'),
  ),
  ends: {
    feed: inTurn(
      hide('sleeve'),
      walk(HERO, LEFT, 800),
      set(HERO, { pose: 'free' }),
      show('firewood'),
      hold('firewood', HERO, 15, 22),
      walk(HERO, 104, 1000),
      drop('firewood'),
      leap('firewood', 400, 12, { x: 148, y: 0 }),
      together(
        pose('flame', 'happy'),
        move('firewood', { density: 0 }, 900),
        effect(flames(COLOURS.fire, 34, 'targets'), 900, { on: 'flame' }),
        hops('flame', 3),
      ),
      omen('Shard Elemental'),
    ),
    bottle: inTurn(
      hide('sleeve'),
      reachFor(118, 500, 300),
      together(puff('flame', 400, 14), pose('flame', 'bottle')),
      hold('flame', HERO, 18, 26),
      set('flame', { layer: 25 }),
      say('flame', '!', 700),
      walk(HERO, 150, 500),
      drop('flame'),
      leap('flame', 600, 24, { x: RIGHT, y: 30 }),
      coins('buyer'),
      omen('Shard Elemental'),
    ),
    leave: inTurn(
      say(HERO, 'ALL THE BEST!', 1000),
      hops('flame', 2, 260, 3),
      goOn(1900),
    ),
  },
};
