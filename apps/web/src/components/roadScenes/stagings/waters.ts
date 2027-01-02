import { aura, burst, claws, cloud, jaws, rings, sparks } from '../../combat/animations/parts';
import type { Ramp } from '../../combat/animations/pixelCanvas';
import { COLOURS, SPRITES } from '../../combat/animations/sprites.constants';
import {
  after, always, being, bob, burning, drop, dusk, effect, enter, fire, flood, glint, goOn, hero, HERO, hide, hold, hops, inTurn, journey, label, leap, LEFT, move, nod, notes, pose, poses, puff, quake, reachFor, RIGHT, run, say, set, show, splash, thing, together, toss, tremble, turn, wait, walk,
} from '../acts';
import type { Act, Actor, Staging } from '../roadScenes.types';
import { camp, coins, coinsFly, heal, hurt, omen, pay, thrownBack, timeWon, treasure } from '../signs';
import { DROP, SOUP } from '../smallSprites.constants';

/** Scenes in the marsh and in the ruins under water. */

/** The water of the river is there from the beginning. */
function river(from: number, to: number): Act {
  return always((stage) => { stage.water = { from, to }; });
}

/** Everybody in the boat glides over the river, and the view with them. */
function sail(way: number, lasts: number): Act {
  return together(
    { lasts, run: (stage, ms) => move('boat', { x: stage.actors.boat.x + way }, lasts).run(stage, ms) },
    { lasts, run: (stage, ms) => { stage.camera += way * (ms / lasts) ** 2 * (3 - 2 * (ms / lasts)); } },
  );
}

export const ferryman: Staging = {
  cast: {
    hero: hero(),
    boat: thing('boat', 164, { y: -6, layer: 12, cut: 1, hasShadow: false }),
    man: being('ferryman', 184, { y: 2, layer: 8, hasShadow: false }),
    crawler: being('Marsh Crawler', 236, { density: 0, y: -50, cut: 1, layer: 15, hasShadow: false }),
    sailor: being('Drowned Sailor', 26, { density: 0, looks: 1, y: -60, cut: 0, layer: 5, hasShadow: false }),
    zombie: being('Skeleton', 62, { density: 0, looks: 1, y: -60, cut: 0, layer: 4, hasShadow: false }),
  },
  more: ['Skeleton'],
  always: together(river(112, 448), bob('boat', 1, 2600), bob('man', 1, 2600)),
  opening: inTurn(enter(66), pose('man', 'ask', 700)),
  ends: {
    pay: inTurn(
      pay('man'),
      set(HERO, { pose: 'free', hasShadow: false }),
      leap(HERO, 450, 16, { x: 140, y: 2 }),
      hold(HERO, 'boat', 22, 8),
      hold('man', 'boat', -20, 8),
      turn('man', 1),
      poses('man', ['row'], 200),
      together(sail(276, 3000), poses('man', ['row', 'stand', 'row', 'stand', 'row', 'stand'], 500)),
      drop(HERO),
      leap(HERO, 450, 16, { x: 478, y: 0 }),
      set(HERO, { hasShadow: true }),
      timeWon(),
    ),
    wade: {
      turns: inTurn(
        set(HERO, { pose: 'free' }),
        walk(HERO, 104, 400),
        set(HERO, { cut: 1, layer: 14 }),
        together(move(HERO, { y: -24 }, 300), splash(HERO)),
        hide('boat', 'man'),
        together(journey(330, 2600), after(900, move(HERO, { y: -34 }, 500)), after(1900, move(HERO, { y: -18 }, 500))),
        set(HERO, { cut: undefined, tint: COLOURS.venom }),
        leap(HERO, 350, 10, { x: 462, y: 0 }),
        together(tremble(HERO, 500), splash(HERO)),
        set(HERO, { tint: undefined }),
        timeWon(),
      ),
      hurt: inTurn(
        set(HERO, { pose: 'free' }),
        walk(HERO, 104, 400),
        set(HERO, { cut: 1, layer: 14 }),
        together(move(HERO, { y: -24 }, 300), splash(HERO)),
        together(walk(HERO, 150, 600), move('man', { x: 260 }, 600), move('boat', { x: 250 }, 600)),
        show('crawler'),
        set('crawler', { x: 192 }),
        together(move('crawler', { y: -6 }, 300, 'out'), splash('crawler')),
        together(effect(jaws(COLOURS.venom), 350, { by: 'crawler' }), after(120, hurt())),
        together(walk(HERO, 104, 500), move('crawler', { y: -60 }, 600)),
        set(HERO, { cut: undefined }),
        leap(HERO, 300, 8, { x: 84, y: 0 }),
        wait(200),
      ),
    },
    take: inTurn(
      pose('man', 'stand'),
      leap('man', 500, 12, { x: 96, y: 0 }),
      set(HERO, { pose: 'free', hasShadow: false }),
      leap(HERO, 500, 16, { x: 158, y: 2 }),
      coins('boat'),
      hold(HERO, 'boat', 0, 8),
      together(move('boat', { x: 196 }, 1400), turn('man', 1), after(300, pose('man', 'point'))),
      show('sailor', 'zombie'),
      together(move('sailor', { y: 0 }, 700), after(200, move('zombie', { y: 0 }, 700)), quake(500, 1)),
      omen('Skeleton'),
    ),
  },
};

const GREEN: Ramp = COLOURS.venom;
const BLUE: Ramp = COLOURS.ice;
const KETTLE = ['kettle', 'fire', 'pot', 'spoon'];

/** So high in the pot is the soup. Only what reaches out of it is seen of the spoon. */
const SOUP_LEVEL = 15;

/** A pot over green flames. One hangs behind them, as it is drawn, and another one before them. */
function kettleAt(x: number, layer = 0, density = 1): Record<string, Actor> {
  const parts: Record<string, Actor> = {
    kettle: thing('kettle', x),
    fire: fire(x, { y: 3, tint: GREEN }),
    pot: thing('pot', x, { y: 9, hasShadow: false }),
    spoon: thing('spoon', x, { y: 17, cut: -9 - SOUP_LEVEL, hasShadow: false }),
  };
  return Object.fromEntries(Object.entries(parts).map(([name, part], index) => [name, { ...part, layer: layer + index, density }]));
}

/** The spoon stirs by itself. When somebody comes closer it stops, and then it stirs faster. */
function stirring(stopsAt = Infinity): Act {
  return always(({ actors: { spoon } }, ms) => {
    const way = Math.min(ms, stopsAt) + Math.max(0, ms - stopsAt - 900) * 2;
    spoon.x += Math.sin(way / 330) * 4;
    spoon.angle = Math.sin(way / 330) * 9;
  });
}

export const kettle: Staging = {
  cast: {
    hero: hero(),
    ...kettleAt(152),
    reeds: thing('nothing', 204, { y: 24, hasShadow: false }),
    buyer: thing('nothing', RIGHT, { y: 30, hasShadow: false }),
  },
  more: ['Bog Witch'],
  always: together(burning('fire'), stirring(900)),
  opening: enter(72),
  ends: {
    season: inTurn(
      reachFor(108, 500, 200),
      toss(SPRITES.leaf, HERO, 'pot', 450, 30),
      set('fire', { tint: BLUE }),
      effect(burst(BLUE, 24), 400, { on: 'pot' }),
      together(say('reeds', 'CLAP. CLAP.', 1100), nod(HERO)),
      toss(SOUP, 'reeds', HERO, 500),
      heal(),
      omen('Bog Witch'),
    ),
    steal: inTurn(
      reachFor(118, 500, 400, tremble('pot', 400)),
      set('kettle', { pose: 'empty' }),
      // The spoon goes on.
      hold('pot', HERO, 16, 16),
      hold('spoon', 'pot', 0, 8),
      set('pot', { layer: 25 }),
      set('spoon', { layer: 26, cut: -16 - SOUP_LEVEL }),
      say(HERO, 'HOT! HOT!', 700),
      walk(HERO, 190, 1000),
      coins('buyer'),
      hide('pot', 'spoon'),
    ),
    taste: {
      healed: inTurn(
        reachFor(112, 500, 200),
        toss(SOUP, 'pot', HERO, 400),
        say(HERO, 'STARS! ONIONS!', 1100),
        heal(),
      ),
      hurt: inTurn(
        reachFor(112, 500, 200),
        toss(SOUP, 'pot', HERO, 400),
        wait(400),
        together(set(HERO, { tint: GREEN }), tremble(HERO, 700), say(HERO, 'NOT SOUP!', 900)),
        set(HERO, { tint: undefined }),
        hurt(),
      ),
    },
  },
};

const WOMEN = ['first', 'second', 'third'];

export const kettle_owners: Staging = {
  cast: {
    hero: hero(),
    first: being('Bog Witch', 132),
    second: being('Hag Servant', 166, { layer: 9 }),
    third: being('Coven Mother', 200, { layer: 8 }),
    ...kettleAt(100, 15, 0),
  },
  always: together(burning('fire'), stirring()),
  opening: inTurn(enter(52), say('second', 'WITH ONIONS.', 1100)),
  ends: {
    pay: inTurn(
      pay('third'),
      nod('third'),
      toss(SOUP, 'second', HERO, 550),
      say(HERO, 'VERY GOOD!', 800),
      heal(),
    ),
    work: inTurn(
      together(puff('kettle', 500, 26), after(150, show(...KETTLE))),
      set(HERO, { pose: 'free' }),
      together(
        dusk(0.55, 2600),
        poses(HERO, ['reach', 'free', 'reach', 'free', 'reach', 'free'], 430),
        say('first', 'TO THE LEFT!', 1100),
        after(1100, notes('second', 1900)),
      ),
      say('first', 'NOT BAD.', 1000),
    ),
    deny: {
      nothing: inTurn(
        say(HERO, 'NOT ME!', 800),
        wait(300),
        say('first', 'HM.', 1000),
        together(...WOMEN.map((name, index) => after(index * 150, walk(name, RIGHT, 1400)))),
        say(HERO, 'PHEW...', 1000),
      ),
      hurt: inTurn(
        say(HERO, 'NOT ME!', 800),
        wait(300),
        together(dusk(0.5, 300), say('third', 'IT WAS.', 1100)),
        together(effect(cloud(COLOURS.shadow, 30), 800, { by: 'third' }), after(250, hurt())),
        omen(),
      ),
    },
  },
};

export const overtime: Staging = {
  cast: {
    hero: hero(),
    digger: being('gravedigger', 180),
    grave: thing('grave', 206, { layer: -3 }),
    coffin: thing('coffin', 126, { layer: 5 }),
    box: thing('box', 118, { density: 0, y: 22, layer: 25, hasShadow: false }),
    bones: being('Skeleton', 126, { density: 0, layer: 15, y: 6 }),
    zombie: being('Zombie', 136, { density: 0, layer: 14, y: 6 }),
    ghost: being('Howling Spirit', 130, { density: 0, layer: 13, y: 10, hasShadow: false }),
  },
  always: always((stage, ms) => {
    const beat = ms % 2200;
    const { coffin } = stage.actors;
    if (beat < 900 && beat % 300 < 90) coffin.y += 1;
    coffin.pose = beat < 900 ? 'fingers' : 'shut';
  }),
  opening: inTurn(enter(62), say('digger', 'EVERY TIME.', 1100)),
  ends: {
    hold: inTurn(
      set(HERO, { pose: 'free' }),
      walk(HERO, 82, 300),
      leap(HERO, 400, 22, { x: 114, y: 22 }),
      set(HERO, { pose: 'sit', hasShadow: false }),
      walk('digger', 172, 250),
      together(
        ...[0, 1, 2, 3].map((blow) => after(blow * 420, inTurn(
          pose('digger', 'raise', 210),
          together(pose('digger', 'hit', 210), effect(sparks(COLOURS.fire, 6, 12), 200, { on: 'coffin' }), quake(120, 1)),
        ))),
        notes(HERO, 1700),
      ),
      set('coffin', { pose: 'nailed', y: 0 }),
      pose('digger', 'scratch'),
      leap(HERO, 350, 10, { x: 82, y: 0 }),
      set(HERO, { pose: 'free', hasShadow: true }),
      coins('digger'),
    ),
    open: {
      cache: inTurn(
        reachFor(88, 400, 500),
        together(set('coffin', { pose: 'open', y: 0 }), quake(250, 1)),
        say('coffin', 'FINALLY!', 1000),
        show('box'),
        leap('box', 400, 14, { x: 100, y: 24 }),
        pose('box', 'open'),
        treasure('box'),
        together(pose('coffin', 'shut'), say('coffin', 'NOT MINE.', 1100)),
      ),
      hurt: inTurn(
        reachFor(88, 400, 500),
        together(set('coffin', { pose: 'open', y: 0 }), quake(400, 2)),
        show('bones', 'zombie', 'ghost'),
        together(
          leap('bones', 350, 20, { x: 106, y: 0 }),
          after(150, leap('zombie', 400, 20, { x: 150, y: 0 })),
          after(250, move('ghost', { x: 128, y: 34 }, 500)),
          after(250, pose('digger', 'scratch')),
        ),
        together(effect(claws(COLOURS.steel), 350, { by: 'bones' }), after(80, hurt()), after(80, walk(HERO, 58, 400, { isBackwards: true }))),
        camp(0, 'bones', 'zombie', 'ghost'),
      ),
    },
    leave: inTurn(
      say(HERO, 'QUIET EVENING!', 1000),
      say('digger', 'HA.', 1000),
      goOn(1900),
    ),
  },
};

const DOOR_X = 172;

export const not_for_you: Staging = {
  cast: {
    hero: hero(LEFT, { y: -5, cut: 0, hasShadow: false }),
    door: thing('door', DOOR_X, { y: 2 }),
    box: thing('box', DOOR_X, { density: 0, layer: 5 }),
    wave: thing('nothing', DOOR_X - 10, { y: 14, hasShadow: false }),
  },
  always: together(river(-60, 140), label('door', ['NOT', 'FOR', 'YOU'], 45, { inPoses: ['shut'], hasBoard: true })),
  opening: inTurn(enter(92), wait(200)),
  ends: {
    open: {
      cache: inTurn(
        set(HERO, { pose: 'free' }),
        leap(HERO, 400, 8, { x: 134, y: 0 }),
        set(HERO, { cut: undefined, hasShadow: true }),
        pose(HERO, 'reach', 350),
        together(pose('door', 'open'), pose(HERO, 'free')),
        show('box'),
        say('door', 'ALL RIGHT,/THEN.', 1200),
        pose('box', 'open'),
        treasure('box'),
      ),
      hurt: inTurn(
        set(HERO, { pose: 'free' }),
        leap(HERO, 400, 8, { x: 134, y: 0 }),
        pose(HERO, 'reach', 350),
        pose('door', 'open', 150),
        flood(-60, 320),
        set(HERO, { pose: 'free' }),
        together(
          ...[0, 1, 2, 3, 4, 5].map((index) => after(index * 130, splash('wave'))),
          ...Array.from({ length: 22 }, (_, index) => after(index * 45, toss(DROP, 'door', HERO, 420, 6 + (index % 5) * 5))),
          quake(900, 2),
          after(250, hurt()),
          after(250, inTurn(set(HERO, { cut: 0 }), leap(HERO, 900, 10, { x: 52, y: -26, spins: -1 }))),
        ),
        move(HERO, { y: -5 }, 500),
      ),
    },
    knock: inTurn(
      leap(HERO, 400, 8, { x: 132, y: 0 }),
      set(HERO, { cut: undefined }),
      together(say(HERO, 'KNOCK KNOCK', 900), tremble('door', 500)),
      wait(900),
      say('door', 'NOT TODAY.', 1400),
    ),
    leave: inTurn(
      walk(HERO, 20, 1100),
      pose('door', 'open', 500),
      turn(HERO, 1),
      pose('door', 'shut'),
      say(HERO, '?', 900),
    ),
  },
};

export const today: Staging = {
  cast: {
    hero: hero(),
    door: thing('door', 208, { pose: 'open', layer: -5, y: 3 }),
    table: thing('table', 146, { layer: 15 }),
    cup: thing('nothing', 122, { y: 30, hasShadow: false }),
    host: thing('nothing', 184, { y: 44, hasShadow: false }),
  },
  always: glint('table', 1500, 20),
  opening: inTurn(enter(52), say('door', 'OH,/IT IS YOU.', 1300)),
  ends: {
    dine: inTurn(
      set(HERO, { pose: 'free' }),
      walk(HERO, 82, 400),
      leap(HERO, 350, 12, { x: 100, y: 12 }),
      set(HERO, { pose: 'sit', hasShadow: false }),
      together(
        ...[0, 1, 2].map((index) => after(index * 450, toss(SOUP, 'host', 'cup', 400, 14))),
        say('host', 'MORE?', 900),
        after(800, say(HERO, 'PLEASE!', 900)),
      ),
      heal(),
      omen(),
    ),
    silver: inTurn(
      reachFor(90, 400, 300),
      coins('table'),
      treasure('table'),
      together(quake(400, 2), tremble('table', 400), say('host', 'BUMP', 800)),
      run(HERO, 24, 500),
      turn(HERO, 1),
      omen(),
    ),
  },
};

const SERPENTS = ['one', 'two', 'three', 'four', 'five'];

export const tribute: Staging = {
  cast: {
    hero: hero(),
    ...Object.fromEntries(SERPENTS.map((name, index) => [name, thing('serpent', 104 + index * 26, {
      y: [0, 5, 7, 5, 0][index], layer: [5, 3, 1, 3, 5][index],
    })])),
  },
  more: ['Naga Warrior'],
  always: together(...SERPENTS.map((name, index) => glint(name, 1700 + index * 250, 5))),
  opening: enter(48),
  ends: {
    give: inTurn(
      pay('three'),
      wait(200),
      together(pose('three', 'shut'), quake(250, 1)),
      effect(aura(COLOURS.water), 900, { on: 'three' }),
      omen('Naga Warrior'),
    ),
    take: inTurn(
      reachFor(70, 300, 200),
      together(coinsFly('one', HERO, 6), after(250, coins('three')), after(500, coinsFly('five', HERO, 6))),
      walk(HERO, 20, 700),
      hide('four'),
      turn(HERO, 1),
      say(HERO, '1, 2, 3...', 1000),
      say(HERO, '4?', 900),
      omen('Naga Warrior'),
    ),
    bow: inTurn(
      reachFor(56, 150, 900),
      goOn(2200),
    ),
  },
};

export const reflection: Staging = {
  cast: {
    hero: hero(),
    twin: being('hero', 150, { y: -14, cut: 0, layer: 5, tint: COLOURS.water, density: 0.8, hasShadow: false }),
    shine: thing('purse', 186, { y: -12, cut: 1, layer: 6, hasShadow: false }),
  },
  more: ['Eldritch Abomination'],
  always: together(river(104, 214), glint('shine', 900, 5)),
  opening: inTurn(enter(66), hops('twin', 2, 300, 5), together(turn('twin', 1), wait(600)), turn('twin', -1)),
  ends: {
    reach: {
      gold: inTurn(
        reachFor(88, 300, 300),
        pose('twin', 'reach'),
        together(pose(HERO, 'reach'), leap('shine', 700, 18, { x: 118, y: 14 }), splash('shine')),
        say('twin', '♥', 700),
        together(pose(HERO, 'free'), hold('shine', HERO, 15, 30)),
        coins('shine'),
        hide('shine'),
        pose('twin', 'free'),
      ),
      hurt: inTurn(
        reachFor(88, 300, 300),
        pose('twin', 'reach'),
        pose(HERO, 'reach', 200),
        together(tremble(HERO, 500), tremble('twin', 500)),
        set(HERO, { cut: 1, hasShadow: false }),
        together(leap(HERO, 350, 8, { x: 120, y: -30 }), after(200, splash(HERO))),
        hurt(),
        set(HERO, { pose: 'free' }),
        together(leap(HERO, 400, 14, { x: 82, y: 0 }), splash(HERO)),
        set(HERO, { cut: undefined, hasShadow: true }),
        omen('Eldritch Abomination'),
      ),
    },
    wave: inTurn(
      hops(HERO, 2, 280, 5),
      nod('twin'),
      turn('twin', 1),
      together(walk('twin', 206, 1300), after(300, move('twin', { y: -70 }, 1000))),
      effect(rings(COLOURS.water, 4, 30, { where: 'self', squash: 0.3, up: 0.05, count: 2 }), 900, { on: 'shine' }),
      omen('Eldritch Abomination'),
    ),
    leave: inTurn(
      walk(HERO, LEFT, 2300, { isBackwards: true }),
      say('twin', '...', 1100),
    ),
  },
};
