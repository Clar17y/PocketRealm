import { aura, claws, cloud, debris, jaws, rings } from '../../combat/animations/parts';
import { COLOURS, SPRITES } from '../../combat/animations/sprites.constants';
import {
  after, always, being, bob, brawl, burning, drop, dusk, effect, enter, fire, flood, glint, goOn, hero, HERO, hide, hold, hops, inTurn, journey, leap, LEFT, mount, move, nod, notes, pose, puff, quake, reachFor, RIGHT, run, say, set, show, splash, strike, thing, together, toss, tremble, turn, wait, walk,
} from '../acts';
import type { Act, Staging } from '../roadScenes.types';
import { camp, coins, heal, hurt, omen, pay, thrownBack, timeWon, treasure } from '../signs';
import { SPARK } from '../smallSprites.constants';

/** Scenes in the forests, in the grove and on the plains. */

/** Somebody jumps at the hero and bites. */
function bite(name: string, to: number): Act {
  return inTurn(
    leap(name, 280, 16, { x: to }),
    together(effect(jaws(COLOURS.steel), 350, { by: name }), after(120, hurt())),
  );
}

export const injured_bandit: Staging = {
  cast: {
    hero: hero(),
    bandit: being('hurt_bandit', 156),
    friend: being('Bandit Grunt', RIGHT),
  },
  more: ['Bandit Grunt'],
  opening: inTurn(enter(70), say('bandit', 'AWKWARD.', 1100)),
  ends: {
    help: inTurn(
      reachFor(118, 600, 800, tremble('bandit', 200)),
      pose('bandit', 'bandaged', 700),
      turn('bandit', 1),
      set('bandit', { pose: 'limp' }),
      walk('bandit', RIGHT, 1400),
      walk('friend', 200, 500),
      nod('friend', 2),
      walk('friend', RIGHT, 600),
      omen('Bandit Grunt'),
    ),
    rob: inTurn(
      reachFor(118, 600, 500, say('bandit', 'HEY!', 700)),
      coins('bandit'),
      say('bandit', 'I KNOW/YOUR FACE!', 1200),
      omen('Bandit Grunt'),
    ),
    leave: inTurn(
      together(goOn(2100), after(1100, say('bandit', 'SAFE JOURNEY.', 1500))),
    ),
  },
};

const GANG = ['grunt', 'thug', 'thrower', 'archer'] as const;
const laugh = together(...GANG.map((name, index) => after(index * 70, hops(name, 3))), say('thug', 'HA HA HA!', 900));

export const bandits_remember: Staging = {
  cast: {
    hero: hero(),
    rope: thing('rope', 104, { layer: 15 }),
    limper: being('hurt_bandit', 206, { pose: 'limp', layer: 5 }),
    archer: being('Highway Bandit', 188, { layer: 7 }),
    thrower: being('Knife Thrower', 172, { layer: 8 }),
    thug: being('Bandit Thug', 156, { layer: 9 }),
    grunt: being('Bandit Grunt', 136),
  },
  more: ['Bandit Grunt'],
  opening: inTurn(enter(58), say('limper', 'THAT ONE!', 1000)),
  ends: {
    pay: inTurn(
      pay('grunt'),
      say('grunt', 'ONE... TWO...', 1100),
      nod('grunt'),
      move('rope', { y: -34 }, 300),
      hide('rope'),
      set(HERO, { layer: 30 }),
      together(goOn(2000), after(500, say('grunt', 'BUSINESS.', 1100))),
    ),
    run: inTurn(
      together(
        run(HERO, LEFT, 800),
        say('thug', 'GET THEM!', 800),
        ...GANG.map((name, index) => after(300 + index * 180, run(name, LEFT - 20, 1400))),
        after(900, walk('limper', 120, 1700)),
      ),
      say('limper', 'FASTER!', 900),
    ),
    fight: {
      gold: inTurn(
        move('rope', { y: -34 }, 150),
        hide('rope'),
        together(run(HERO, 130, 500), brawl([HERO, ...GANG], 148, 2000)),
        set(HERO, { x: 126, pose: 'guard', layer: 30 }),
        ...GANG.map((name, index) => set(name, { angle: 90, y: -12, isBreathing: false, x: 150 + index * 22 })),
        wait(500),
        together(walk('limper', RIGHT, 1100), coins('thug')),
      ),
      hurt: inTurn(
        move('rope', { y: -34 }, 150),
        hide('rope'),
        together(run(HERO, 130, 500), brawl([HERO, ...GANG], 148, 1700)),
        set(HERO, { x: 110 }),
        thrownBack(-52),
        laugh,
        omen('Bandit Grunt'),
      ),
    },
  },
};

export const bandit_repays: Staging = {
  cast: {
    hero: hero(),
    oak: thing('oak', 186, { layer: -5 }),
    bandit: being('hurt_bandit', 158, { pose: 'lean' }),
    sack: thing('sack', 130),
    wood: thing('embers', 318),
    fire: fire(318),
    grunt: being('Bandit Grunt', 284, { looks: 1 }),
    thug: being('Bandit Thug', 356),
  },
  more: ['Bandit Grunt'],
  always: burning('fire'),
  opening: inTurn(enter(70), say('bandit', 'NOT BOTH.', 1100)),
  ends: {
    sack: inTurn(
      reachFor(104, 400, 500, tremble('sack', 400)),
      treasure('sack'),
      wait(200),
    ),
    listen: inTurn(
      say('bandit', 'PSST...', 800),
      say('bandit', 'THEY SLEEP/OVER THERE', 1200),
      camp(190, 'grunt', 'thug'),
      omen('Bandit Grunt'),
    ),
  },
};

export const wolf_in_the_trap: Staging = {
  cast: {
    hero: hero(),
    wolf: being('Timber Wolf', 162),
    trap: thing('trap', 140, { pose: 'shut', layer: 15, hasShadow: false }),
  },
  more: ['Timber Wolf', 'resource:Wolf Pelt'],
  opening: enter(70),
  ends: {
    free: {
      effect: inTurn(
        reachFor(102, 500, 600),
        together(pose('trap', 'open'), tremble('trap', 200), hops('wolf', 1, 300, 8)),
        walk(HERO, 76, 500, { isBackwards: true }),
        wait(700),
        run('wolf', RIGHT, 700),
        say('hero', '...', 700),
        omen('Timber Wolf'),
      ),
      hurt: inTurn(
        reachFor(102, 500, 600),
        together(pose('trap', 'open'), tremble('trap', 200)),
        bite('wolf', 124),
        wait(200),
        run('wolf', RIGHT, 700),
      ),
    },
    pelt: inTurn(
      walk(HERO, 104, 500),
      strike('wolf'),
      together(move('wolf', { density: 0 }, 400), puff('wolf', 500)),
      set('wolf', { picture: 'resource:Wolf Pelt', density: 1, scale: 0.5, isBreathing: false }),
      leap('wolf', 400, 20, { x: 118, y: 20 }),
      coins('wolf'),
      omen('Timber Wolf'),
    ),
    leave: inTurn(
      together(walk(HERO, 200, 1600), after(800, turn('wolf', 1))),
      turn(HERO, -1),
      wait(700),
      walk(HERO, RIGHT, 800),
      wait(200),
    ),
  },
};

export const shrine_with_a_bowl: Staging = {
  cast: { hero: hero(), shrine: thing('shrine', 150) },
  always: glint('shrine', 1900, 9),
  opening: enter(74),
  ends: {
    give: inTurn(
      pay('shrine'),
      wait(300),
      effect(aura(COLOURS.gold), 900, { on: 'shrine' }),
      omen(),
    ),
    take: inTurn(
      reachFor(118, 600),
      coins('shrine'),
      walk(HERO, 62, 700),
      together(
        dusk(0.5, 500),
        effect(rings(COLOURS.shadow, 6, 60, { where: 'self', count: 2, width: 3 }), 1000, { on: 'shrine' }),
        say('shrine', 'DONG', 900),
      ),
      turn(HERO, 1),
      omen(),
    ),
    drink: {
      healed: inTurn(
        reachFor(118, 600, 700),
        heal(),
        say(HERO, 'SPRING!', 900),
      ),
      hurt: inTurn(
        reachFor(118, 600, 700),
        together(set(HERO, { tint: COLOURS.venom }), tremble(HERO, 600), say(HERO, 'BLEH', 800)),
        set(HERO, { tint: undefined }),
        hurt(),
      ),
    },
  },
};

export const heavy_basket: Staging = {
  cast: {
    hero: hero(),
    basket: thing('basket', 126, { layer: 15 }),
    woman: being('sage_woman', 166),
  },
  more: ['resource:Forest Sage'],
  opening: inTurn(enter(66), say('woman', 'YOU HAVE/A BACK.', 1300)),
  ends: {
    carry: inTurn(
      reachFor(98, 400),
      hold('basket', HERO, -18, 20),
      turn('woman', 1),
      together(
        journey(250, 3000),
        walk('woman', 400, 3000),
        say('woman', 'MY KNEES...', 1100),
        after(1200, say('woman', 'AND IN SPRING', 900)),
        after(2100, say('woman', 'MY KNEES!', 800)),
      ),
      omen('resource:Forest Sage'),
    ),
    remedy: inTurn(
      pose('woman', 'leaf', 400),
      toss(SPRITES.leaf, 'woman', HERO, 500),
      say(HERO, 'GULP', 600),
      heal(),
    ),
    pretend: inTurn(
      turn(HERO, -1),
      notes(HERO, 1900),
      together(pose('woman', 'point'), say('woman', 'HMPH!', 900)),
      turn('woman', 1),
      together(walk('woman', RIGHT, 1000), notes(HERO, 1000)),
      turn(HERO, 1),
    ),
  },
};

export const rat_with_a_crown: Staging = {
  cast: {
    hero: hero(),
    boy: being('sword_boy', 150),
    cottage: thing('cottage', 364, { density: 0, layer: -5 }),
    mother: being('mother', 334, { density: 0, layer: 5 }),
    king: being('Giant Rat', 352, { density: 0 }),
    queen: being('Cave Rat', 322, { density: 0, layer: 12 }),
    mouse: being('Field Mouse', 380, { density: 0, layer: 12 }),
  },
  opening: inTurn(enter(70), say('boy', 'A RAT WITH/A CROWN!', 1300)),
  ends: {
    follow: inTurn(
      show('king', 'queen', 'mouse'),
      pose('boy', 'show', 500),
      turn('boy', 1),
      together(journey(90, 1000), walk('boy', 250, 1000)),
      say('boy', 'SUPPER!', 600),
      together(run('boy', LEFT, 1100), camp(110, 'queen', 'king', 'mouse')),
    ),
    home: inTurn(
      show('cottage', 'mother'),
      turn('boy', 1),
      together(journey(190, 2100), walk('boy', 290, 2100)),
      say('mother', 'THERE YOU ARE!', 1000),
      pose('mother', 'purse'),
      coins('mother'),
      run('boy', 320, 300),
      hide('boy'),
      pose('mother', 'hug'),
      say('mother', 'MY BRAVE BOY!', 1100),
    ),
    laugh: inTurn(
      say(HERO, 'HA HA HA!', 900),
      pose('boy', 'sulk', 300),
      together(goOn(2000), after(900, say('boy', 'THE LAST ONE/LAUGHED, TOO', 1700))),
    ),
  },
};

export const cocoon: Staging = {
  cast: {
    hero: hero(),
    left: thing('oak', 124, { layer: -6 }),
    right: thing('oak', 200, { layer: -6, looks: 1 }),
    cocoon: thing('cocoon', 162, { y: 2, hasShadow: false }),
    merchant: being('merchant', 158, { density: 0 }),
    spider: being('Forest Spider', 170, { density: 0, y: 110, layer: 15, hasShadow: false }),
  },
  more: ['Forest Spider'],
  always: always((stage, ms) => {
    const { cocoon: one } = stage.actors;
    const isTwitching = ms % 1500 < 350;
    if (isTwitching) one.x += Math.sin(ms / 16) > 0 ? 1 : 0;
    one.pose = ms % 3000 < 1500 && isTwitching ? 'face' : 'whole';
    stage.behind.push((canvas, { topOf, stage: { actors } }) => {
      if (actors.cocoon.density < 1) return;
      const { x, y } = topOf('cocoon');
      for (const aside of [-34, -11, 13, 36]) canvas.line({ x, y: y + 3 }, { x: x + aside, y: 0 }, COLOURS.smoke[1]);
    });
  }),
  opening: inTurn(enter(64), say('cocoon', 'MMMH! MMH!', 1100)),
  ends: {
    cut: {
      gold: inTurn(
        walk(HERO, 104, 500),
        strike('cocoon'),
        set('cocoon', { pose: 'torn' }),
        show('merchant'),
        leap('merchant', 350, 14, { x: 138 }),
        together(say('merchant', 'FREE!', 800), hops('merchant', 2)),
        coins('merchant'),
        run('merchant', RIGHT, 900),
      ),
      hurt: inTurn(
        walk(HERO, 104, 500),
        strike('cocoon'),
        set('cocoon', { pose: 'torn' }),
        wait(400),
        show('spider'),
        together(quake(400, 1), move('spider', { x: 140, y: 22 }, 500, 'in')),
        together(effect(jaws(COLOURS.venom), 350, { by: 'spider' }), after(120, hurt())),
        omen('Forest Spider'),
      ),
    },
    burn: inTurn(
      toss(SPARK, HERO, 'cocoon', 500),
      together(
        effect(cloud(COLOURS.fire, 30, { where: 'targets' }), 900, { on: 'cocoon' }),
        move('cocoon', { density: 0 }, 900),
        quake(300, 1),
      ),
      puff('cocoon', 700, 26),
      omen('Forest Spider'),
    ),
    leave: inTurn(
      say(HERO, '...', 600),
      walk(HERO, LEFT, 2400, { isBackwards: true }),
      say('cocoon', 'HMPH.', 900),
    ),
  },
};

const PIGLETS = Array.from({ length: 7 }, (_, index) => `piglet ${index + 1}`);

export const right_of_way: Staging = {
  cast: {
    hero: hero(),
    boar: being('Great Boar', 90, { layer: 12 }),
    // In a row, each a little in front of the one before, so that every head is seen.
    ...Object.fromEntries(PIGLETS.map((name, index) => [name, being('piglet', 137 + index * 14, { y: (index % 2) * 4, layer: 5 + index / 10 })])),
  },
  more: ['Great Boar'],
  opening: inTurn(enter(30), together(say('piglet 1', 'ZZZ', 1000), after(400, say('piglet 5', 'ZZZ', 1000)))),
  ends: {
    wait: inTurn(
      dusk(0.4, 900),
      say('boar', 'GRUNT.', 900),
      ...PIGLETS.map((name) => set(name, { pose: 'awake' })),
      turn('boar', 1),
      together(
        ...PIGLETS.map((name, index) => after((6 - index) * 90, walk(name, RIGHT, 1100))),
        after(700, walk('boar', RIGHT, 1700)),
      ),
      omen('Great Boar'),
    ),
    clap: {
      turns: inTurn(
        say(HERO, 'CLAP! CLAP!', 700),
        ...PIGLETS.map((name) => set(name, { pose: 'awake' })),
        together(...['boar', ...PIGLETS].map((name) => hops(name, 1, 300, 12))),
        together(run('boar', RIGHT, 800), ...PIGLETS.map((name, index) => after((6 - index) * 40, run(name, RIGHT, 700)))),
        hide('boar', ...PIGLETS),
        journey(260, 1500, { isRunning: true }),
        timeWon(),
      ),
      hurt: inTurn(
        say(HERO, 'CLAP! CLAP!', 700),
        ...PIGLETS.map((name) => set(name, { pose: 'awake' })),
        together(tremble('boar', 500), say('boar', 'GRRR', 600)),
        run('boar', 62, 320),
        together(thrownBack(-20), walk('boar', 90, 900, { isBackwards: true })),
        omen('Great Boar'),
      ),
    },
    around: inTurn(
      set(HERO, { layer: -2 }),
      together(
        walk(HERO, RIGHT, 2900),
        move(HERO, { y: 7 }, 500),
        after(700, effect(debris([SPRITES.leaf], 5, 14), 700)),
        after(800, say(HERO, 'OW', 500)),
        after(1700, effect(debris([SPRITES.leaf], 5, 14), 700)),
        after(1800, say(HERO, 'OW!', 500)),
      ),
      say('piglet 2', 'ZZZ', 800),
    ),
  },
};

export const seedling: Staging = {
  cast: {
    hero: hero(),
    seedling: being('seedling', 124, { layer: 25 }),
    woodcutter: being('woodcutter', RIGHT),
  },
  more: ['Elder Treant'],
  opening: inTurn(enter(74), pose('seedling', 'afraid', 400)),
  ends: {
    replant: inTurn(
      hide('woodcutter'),
      reachFor(98, 400, 600, tremble('seedling', 400)),
      set('seedling', { pose: 'out' }),
      hold('seedling', HERO, 17, 30),
      journey(190, 2000),
      pose(HERO, 'reach', 300),
      drop('seedling'),
      move('seedling', { y: 0 }, 250),
      pose('seedling', 'smile'),
      pose(HERO, 'free'),
      together(hops('seedling', 2, 260, 4), notes('seedling', 1900, '♥', COLOURS.blood), after(900, omen('Elder Treant'))),
    ),
    sell: inTurn(
      walk('woodcutter', 176, 900),
      pose('woodcutter', 'purse', 200),
      coins('woodcutter'),
      tremble('seedling', 400),
      hold('seedling', 'woodcutter', 20, 24),
      pose('woodcutter', 'walk'),
      walk('woodcutter', RIGHT, 1000),
      omen('Elder Treant'),
    ),
    step: inTurn(
      set('seedling', { layer: 5 }),
      leap(HERO, 500, 16, { x: 158 }),
      walk(HERO, RIGHT, 1100),
      set('seedling', { pose: 'afraid' }),
      together(walk('woodcutter', 190, 1000), tremble('seedling', 1200)),
      wait(300),
    ),
  },
};

const FLOWERS = ['flowers 1', 'flowers 2', 'flowers 3', 'flowers 4'];

export const bright_glade: Staging = {
  cast: {
    hero: hero(),
    ...Object.fromEntries(FLOWERS.map((name, index) => [name, thing('flowers', 106 + index * 32, { layer: index % 2 ? 25 : 5, y: index % 2 ? -4 : 3, hasShadow: false })])),
    bunch: thing('flowers', 0, { density: 0, layer: 30, hasShadow: false }),
    flower: thing('flower', 0, { density: 0, layer: 30, hasShadow: false }),
    wolf: being('Timber Wolf', RIGHT),
  },
  more: ['Timber Wolf', 'resource:Moonpetal'],
  always: together(...FLOWERS.map((name, index) => glint(name, 1300 + index * 300, 12))),
  opening: enter(66),
  ends: {
    pick: {
      gold: inTurn(
        pickFlowers(),
        walk(HERO, 90, 600),
        coinsComeIn(),
      ),
      hurt: inTurn(
        pickFlowers(),
        together(run('wolf', 204, 500), after(200, say(HERO, '!', 500))),
        drop('bunch'),
        together(leap('bunch', 400, 24, { x: 110, y: 0, spins: 1 }), bite('wolf', 184)),
        omen('Timber Wolf'),
      ),
    },
    learn: inTurn(
      reachFor(84, 300),
      show('flower'),
      hold('flower', HERO, 18, 30),
      turn(HERO, -1),
      wait(400),
      turn(HERO, 1),
      say(HERO, 'SHADE. WATER./SILENCE.', 1300),
      omen('resource:Moonpetal'),
    ),
    leave: inTurn(
      together(walk(HERO, LEFT, 2900, { isBackwards: true }), after(300, say(HERO, 'SHHH', 1000))),
    ),
  },
};

function pickFlowers(): Act {
  return inTurn(
    reachFor(100, 400, 350),
    hide('flowers 1'),
    show('bunch'),
    hold('bunch', HERO, 15, 22),
    reachFor(132, 400, 350),
    hide('flowers 2'),
    reachFor(160, 400, 350),
    hide('flowers 3'),
  );
}

/** An alchemist pays, but is not seen. */
function coinsComeIn(): Act {
  return inTurn(turn(HERO, 1), hide('bunch'), set('wolf', { x: RIGHT, y: 30 }), coins('wolf'));
}

export const fair_offer: Staging = {
  cast: { hero: hero(), fae: being('fae_dealer', 156) },
  more: ['Thorn Fairy'],
  opening: inTurn(enter(74), say('fae', 'SOMETHING SMALL.', 1300)),
  ends: {
    accept: inTurn(
      pose('fae', 'gold', 300),
      coins('fae'),
      say(HERO, 'REAL.', 800),
      pose('fae', 'smile', 500),
    ),
    haggle: {
      gold: inTurn(
        say(HERO, '500? 600?', 1000),
        together(pose('fae', 'laugh', 700), hops('fae', 2, 260, 2)),
        pose('fae', 'gold'),
        coins('fae'),
      ),
      effect: inTurn(
        say(HERO, '500? 600?', 1000),
        say('fae', 'HOW COMMON.', 1100),
        together(puff('fae', 600, 26, COLOURS.arcane), after(150, hide('fae'))),
        pinched(HERO),
        omen('Thorn Fairy'),
      ),
    },
    decline: inTurn(
      pose('fae', 'write', 300),
      say('fae', 'NEXT TIME,/MAYBE.', 1200),
      together(goOn(2000), after(1100, say('fae', 'SCRITCH', 1000))),
    ),
  },
};

/** Something unseen pinches from behind. */
function pinched(name: string): Act {
  return inTurn(
    together(hops(name, 1, 300, 10), say(name, 'OW!', 500)),
    turn(name, -1),
    wait(300),
    together(hops(name, 1, 300, 10), say(name, 'OW!', 500)),
    turn(name, 1),
  );
}

export const something_small: Staging = {
  cast: { hero: hero(), fae: being('fae_dealer', 156) },
  more: ['Thorn Fairy'],
  opening: inTurn(enter(74), say('fae', 'LATER IS NOW.', 1300)),
  ends: {
    gold: inTurn(
      pay('fae'),
      pose('fae', 'gold', 500),
      nod('fae'),
      say('fae', 'YOU SEE?', 1100),
    ),
    afternoon: inTurn(
      say(HERO, 'HM?', 500),
      together(dusk(0.75, 2200), effect(rings(COLOURS.gold, 30, 4, { count: 4 }), 2200)),
      pose('fae', 'laugh', 600),
      together(tremble(HERO, 300), say(HERO, 'MY KNEES...', 1200)),
    ),
    joke: {
      effect: inTurn(
        say(HERO, 'TAKE HIS!', 800),
        pose('fae', 'laugh'),
        together(hops('fae', 4, 220, 3), say('fae', 'HA HA HA!', 1000)),
        leap('fae', 500, 12, { y: -8, x: 166 }),
        move('fae', { angle: 24 }, 200),
        say('fae', 'GO!', 800),
        omen('Thorn Fairy'),
      ),
      hurt: inTurn(
        say(HERO, 'TAKE HIS!', 800),
        together(dusk(0.7, 700), wait(1100)),
        say('fae', '...', 700),
        together(effect(cloud(COLOURS.shadow, 30), 700), after(200, hurt())),
        omen(),
      ),
    },
  },
};

export const lantern: Staging = {
  cast: {
    hero: hero(),
    lantern: thing('lantern', 96, { y: 38, layer: 15, hasShadow: false }),
    slab: thing('slab', 372, { hasShadow: false }),
    box: thing('box', 372, { density: 0, layer: 5 }),
  },
  always: together(
    bob('lantern', 2, 1500),
    always((stage, ms) => {
      stage.behind.push((canvas, { middleOf, stage: { actors } }) => {
        if (actors.lantern.pose !== 'lit') return;
        const radius = 15 + Math.sin(ms / 300) * 1.5;
        canvas.disc(middleOf('lantern'), radius, COLOURS.ice[2], 0.2);
        canvas.disc(middleOf('lantern'), radius * 0.7, COLOURS.ice[1], 0.3);
      });
    }),
  ),
  opening: inTurn(
    together(enter(60), move('lantern', { x: 140 }, 1200)),
    hops('lantern', 2, 220, 3),
  ),
  ends: {
    follow: {
      cache: inTurn(
        together(journey(250, 2500), move('lantern', { x: 372 }, 2400, 'none')),
        wait(200),
        set('lantern', { pose: 'dark' }),
        move('lantern', { y: 14 }, 300, 'in'),
        move('lantern', { x: 404, y: 0 }, 250),
        reachFor(336, 300, 500, tremble('slab', 500)),
        together(move('slab', { x: 392, y: 3, angle: 12 }, 300), show('box')),
        set('box', { pose: 'open' }),
        treasure('box'),
      ),
      hurt: inTurn(
        flood(312, 700),
        hide('slab'),
        together(journey(250, 2500), move('lantern', { x: 372 }, 2400, 'none')),
        set(HERO, { cut: 1, hasShadow: false }),
        together(leap(HERO, 400, 8, { x: 336, y: -30 }), after(250, splash(HERO))),
        hurt(),
        say(HERO, '#*!?#!', 900),
        set('lantern', { pose: 'dark' }),
        wait(700),
      ),
    },
    greet: inTurn(
      say(HERO, 'GOOD EVENING.', 1100),
      hops('lantern', 1, 400, 6),
      set('lantern', { layer: 5 }),
      together(journey(190, 2100), after(500, move('lantern', { x: 208 }, 1600, 'none'))),
      omen(),
    ),
  },
};

export const nest: Staging = {
  cast: {
    hero: hero(),
    rock: thing('nest_rock', 166, { layer: -4 }),
    egg: thing('egg', 112, { layer: 25 }),
    harpy: being('Harpy', RIGHT, { y: 50, layer: 30, hasShadow: false }),
    top: thing('nothing', 166, { y: 74, hasShadow: false }),
  },
  more: ['Harpy'],
  always: together(glint('top', 1100, 14), bob('harpy', 3, 900)),
  opening: enter(64),
  ends: {
    climb: {
      gold: inTurn(
        climb(24),
        coins('top'),
        climb(0),
      ),
      hurt: inTurn(
        climb(24),
        say(HERO, 'SHINY...', 600),
        move('harpy', { x: 178, y: 44 }, 450),
        together(effect(claws(COLOURS.steel), 350, { by: 'harpy' }), after(80, hurt()), after(150, leap(HERO, 500, 6, { x: 120, y: 0 }))),
        move('harpy', { x: RIGHT, y: 70 }, 600),
        omen('Harpy'),
      ),
    },
    egg: inTurn(
      reachFor(88, 300),
      hold('egg', HERO, 15, 28),
      climb(24),
      drop('egg'),
      leap('egg', 350, 10, { x: 166, y: 74 }),
      set('egg', { layer: -5 }),
      climb(0),
      together(move('harpy', { x: 190, y: 54 }, 700), say('harpy', 'SCREE?', 1000)),
      omen('Harpy'),
    ),
    around: inTurn(
      set(HERO, { layer: -8 }),
      walk(HERO, 204, 1700),
      turn(HERO, -1),
      say(HERO, 'LIKE A CROWN', 1200),
      walk(HERO, RIGHT, 700),
    ),
  },
};

/** Up the needle of rock, or down again. */
function climb(to: number): Act {
  return inTurn(
    set(HERO, { pose: 'free' }),
    walk(HERO, 140, 600),
    set(HERO, { hasShadow: false }),
    {
      lasts: 900,
      run: (stage, ms) => {
        const one = stage.actors[HERO];
        one.y += (to - one.y) * (ms / 900);
        if (ms < 900) one.pose = `carry${1 + (Math.floor(ms / 110) % 4)}`;
      },
    },
  );
}

/** Everybody gallops, and the view goes with them. */
function gallop(way: number, lasts: number, lead: number): Act {
  return together(
    journey(way, lasts, { name: 'horse' }),
    { lasts, run: (stage, ms) => walk('rider', stage.actors.rider.x + way + lead, lasts, { isRunning: true }).run(stage, ms) },
  );
}

const toHorse = inTurn(mount('horse', 118), turn('rider', 1));

export const rider: Staging = {
  cast: {
    hero: hero(),
    horse: being('horse', 118, { layer: 10 }),
    rider: being('courier', 178, { layer: 5 }),
  },
  opening: inTurn(
    enter(58),
    say('rider', 'RIDE? OR RACE?', 1200),
  ),
  ends: {
    ride: inTurn(
      pay('rider'),
      toHorse,
      together(gallop(380, 2500, 0), after(500, notes('rider', 1900))),
      timeWon(),
    ),
    race: {
      gold: inTurn(
        pay('rider'),
        toHorse,
        say('rider', 'GO!', 400),
        gallop(220, 1400, -28),
        gallop(150, 900, -66),
        set('rider', { pose: 'purse', looks: 1 }),
        say(HERO, 'BY A NOSE!', 900),
        coins('rider'),
      ),
      nothing: inTurn(
        pay('rider'),
        toHorse,
        say('rider', 'GO!', 400),
        gallop(260, 1700, 30),
        gallop(150, 1000, 90),
        say(HERO, 'COUGH', 1000),
      ),
    },
    walk: inTurn(
      turn('rider', 1),
      turn('horse', 1),
      together(run('rider', RIGHT + 20, 700), after(150, run('horse', RIGHT, 800))),
      together(puff('horse', 900, 30, COLOURS.earth), puff(HERO, 900, 22, COLOURS.earth)),
      together(tremble(HERO, 500), say(HERO, 'COUGH', 1000)),
    ),
  },
};
