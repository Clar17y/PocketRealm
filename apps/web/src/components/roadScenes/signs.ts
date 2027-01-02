import type { RoadSceneOption, RoadSceneOutcome, RoadSceneResult, WorldEventEffectType } from '@pocketrealm/shared';
import { aura, burst, rising, sparks } from '../combat/animations/parts';
import { pick } from '../combat/animations/pixelCanvas';
import type { Ramp, Sprite } from '../combat/animations/pixelCanvas';
import { COLOURS, SPRITES } from '../combat/animations/sprites.constants';
import { after, during, effect, HERO, hops, inTurn, lookAt, move, quake, together, wait } from './acts';
import { textWidth, writeBold } from './pixelText';
import type { Act, Kind, Sign, Stage, Staging } from './roadScenes.types';
import { COINS, HOURGLASS, LARGE_COIN } from './smallSprites.constants';

const GOOD: readonly WorldEventEffectType[] = ['damage_down', 'spawn_rate_down', 'hp_down', 'yield_up', 'drop_rate_up'];

const NUMBER_MS = 1400;

const RED = COLOURS.blood;
const BLUE = COLOURS.ice;

/** What tells that an outcome is of a kind. The first kind counts that fits and that the option has. */
const KINDS: Record<Kind, (outcome: RoadSceneOutcome) => boolean> = {
  hurt: ({ health = 0 }) => health < 0,
  healed: ({ health = 0 }) => health > 0,
  gold: ({ gold }) => Boolean(gold),
  turns: ({ turns }) => Boolean(turns),
  cache: ({ cache }) => Boolean(cache),
  camp: ({ camp }) => Boolean(camp),
  effect: ({ effect: change }) => Boolean(change),
  nothing: () => true,
};

/**
 * Whether this outcome can have led to the result, which doesn't name it. Turns are lost when the bank is full, and no health changes
 * for who is healthy or nearly dead. Then only how the player is afterwards tells what had been promised.
 */
function canLeadTo({ gold, turns = 0, health = 0, cache, camp, effect: change }: RoadSceneOutcome, result: RoadSceneResult): boolean {
  const { hp } = result.stateUpdates;
  const isHealthy = !hp || hp.currentHp > hp.maxHp / 2;
  return Boolean(gold) === result.gold > 0
    && (result.turnsWon > 0 ? turns > 0 : turns === 0 || result.turns.timeToCapMs === null)
    && (result.health !== 0 ? health * result.health > 0 : health === 0 || (health > 0) === isHealthy)
    && Boolean(cache) === (result.cache !== null)
    && Boolean(camp) === (result.camp !== null)
    && change?.title === result.effect?.title;
}

/** How an option ended, as the result tells. Undefined if nobody has thought of such an end. */
export function endOf({ ends }: Staging, { key, outcomes }: RoadSceneOption, result: RoadSceneResult): Act | undefined {
  const end = ends[key];
  if (!end || 'run' in end) return end;
  const outcome = outcomes.find((one) => canLeadTo(one, result));
  const kind = outcome && (Object.keys(KINDS) as Kind[]).find((one) => end[one] && KINDS[one](outcome));
  return kind && end[kind];
}

/** A number that rises over somebody's head, with a small picture in front of it. */
function rise(stage: Stage, share: number, text: string, paint: number, icon?: Sprite, name = HERO): void {
  stage.inFront.push((canvas, { topOf }) => {
    const width = textWidth(text, 2) + (icon ? icon.rows[0].length + 3 : 0);
    const top = topOf(name);
    const risen = top.y - 14 - 12 * (1 - (1 - share) ** 3);
    // High up there is no room above the head, only beside it.
    const left = risen < 0 ? top.x - width - 16 : top.x - width / 2;
    const x = Math.round(Math.max(2, Math.min(canvas.width - width - 2, left)));
    const y = Math.round(Math.max(3, Math.min(canvas.height - 14, risen)));
    if (icon) canvas.sprite(icon, { x: x + icon.rows[0].length / 2, y: y + 5 });
    writeBold(canvas, text, { x: x + width - textWidth(text, 2), y }, paint);
  });
}

function signOf(sign: Sign, lasts: number, run: (stage: Stage, result: RoadSceneResult, share: number, ms: number) => void): Act {
  const shown = during(lasts, (stage, share, ms) => {
    if (stage.result) run(stage, stage.result, share, ms);
  });
  return {
    lasts,
    run: (stage, ms) => {
      stage.signs.add(sign);
      shown.run(stage, ms);
    },
  };
}

/** Coins that fly from one to another, one after the other. */
export function coinsFly(from: string, to: string, count: number, lasts = 900): Act {
  return during(lasts, (stage, _, ms) => {
    stage.inFront.push((canvas, { middleOf }) => {
      const [begin, end] = [middleOf(from), middleOf(to)];
      const flight = lasts * 0.55;
      for (let index = 0; index < count; index++) {
        const share = (ms - (index / count) * (lasts - flight)) / flight;
        if (share < 0 || share > 1) continue;
        const height = 16 + ((index * 7) % 12);
        canvas.sprite(COINS[Math.floor(ms / 60 + index) % COINS.length], {
          x: begin.x + (end.x - begin.x) * share + ((index * 5) % 7) - 3,
          y: begin.y + (end.y - begin.y) * share - height * 4 * share * (1 - share),
        });
      }
    });
  });
}

/** The gold that the player has won flies from somebody to them. */
export function coins(from: string): Act {
  return together(
    coinsFly(from, HERO, 9),
    after(450, signOf('gold', NUMBER_MS, (stage, { gold }, share) => {
      if (gold > 0) rise(stage, share, `+${gold}`, COLOURS.gold[1], LARGE_COIN);
    })),
  );
}

/** The price that the player pays. */
export function pay(to: string): Act {
  return coinsFly(HERO, to, 7);
}

/** The turns that the player has won. */
export function timeWon(): Act {
  return signOf('turnsWon', NUMBER_MS, (stage, { turnsWon }, share) => {
    if (turnsWon > 0) rise(stage, share, `+${turnsWon}`, BLUE[1], HOURGLASS);
  });
}

/** It hurts. */
export function hurt(): Act {
  const number = signOf('health', NUMBER_MS - 400, (stage, { health }, share) => {
    if (health < 0) rise(stage, share, `${health}`, RED[1]);
  });
  const red = during(160, (stage) => { stage.actors[HERO].tint = RED; });
  return together(number, red, quake(280, 2), effect(burst(COLOURS.fire, 16), 300), effect(sparks(RED, 10, 20), 420));
}

/** It does good. */
export function heal(): Act {
  return together(
    signOf('health', NUMBER_MS, (stage, { health }, share) => {
      if (health > 0) rise(stage, share, `+${health}`, COLOURS.nature[1]);
    }),
    effect(rising(SPRITES.cross, 7), 1100),
    effect(aura(COLOURS.nature), 900),
  );
}

/** What was in a hidden cache comes out of its box, one thing after the other. */
export function treasure(from: string): Act {
  const each = 260;
  return signOf('cache', 1900, (stage, { cache }, _, ms) => {
    if (!cache) return;
    const names = [
      ...cache.materials.map(({ name }) => `resource:${name}`),
      ...(cache.soulboundItem ? [`item:${cache.soulboundItem.name}`] : []),
    ].slice(0, 5);
    const from_ = stage.actors[from];
    names.forEach((picture, index) => {
      const share = Math.min(1, (ms - index * each) / 500);
      if (share <= 0) return;
      const end = from_.x + (index - (names.length - 1) / 2) * 24;
      stage.actors[`treasure ${index}`] = {
        ...from_, picture, scale: 0.5, layer: 40, tint: undefined, heldBy: undefined, isBreathing: false, hasShadow: false, angle: 0, density: 1,
        x: from_.x + (end - from_.x) * share,
        y: from_.y + (Math.min(56, from_.y + 42) - from_.y) * (1 - (1 - share) ** 2) + Math.sin(ms / 180 + index) * share * 1.5,
      };
    });
    stage.inFront.push((canvas, { middleOf }) => {
      const { x, y } = middleOf(from);
      for (let ray = 0; ray < 7; ray++) {
        const angle = -Math.PI * (0.15 + 0.7 * (ray / 6)) + Math.sin(ms / 400) * 0.1;
        canvas.streak({ x, y }, { x: x + Math.cos(angle) * 26, y: y + Math.sin(angle) * 26 }, 3, COLOURS.gold, 0.2, 0.35);
      }
    });
  });
}

/** The names of the pictures that a treasure needs. */
export function picturesOf(result: RoadSceneResult | null): string[] {
  const { materials = [], soulboundItem } = result?.cache ?? {};
  return [...materials.map(({ name }) => `resource:${name}`), ...(soulboundItem ? [`item:${soulboundItem.name}`] : [])];
}

/** The camp that the player has found comes into view, so far to the right, and everybody there jumps up. */
export function camp(way: number, ...names: string[]): Act {
  return together(
    signOf('camp', 2900, () => undefined),
    lookAt(way, 1600, ...names.map((name, index) => after(500 + index * 130, hops(name, 2)))),
  );
}

/** A ghost of those who change for the player from now on: green if it is good, red if it is not. */
export function omen(picture?: string): Act {
  const ghost = signOf('effect', 1700, (stage, { effect: change }, share) => {
    if (!change) return;
    const colours: Ramp = GOOD.includes(change.effectType) ? COLOURS.nature : COLOURS.blood;
    const density = Math.min(1, share * 5) * (share < 0.6 ? 0.8 : 0.8 * ((1 - share) / 0.4));
    if (picture) {
      const one = stage.actors[HERO];
      stage.actors.omen = {
        ...one, picture, pose: 'one', scale: 0.5, layer: 50, heldBy: undefined, cut: undefined, angle: 0, isBreathing: false, hasShadow: false,
        x: Math.max(stage.camera + 26, one.x), y: 50 + share * 7, density, tint: colours,
      };
      return;
    }
    const sign = GOOD.includes(change.effectType) ? SPRITES.shield : SPRITES.skull;
    const paints = Object.fromEntries(Object.entries(sign.colours).map(([letter, paint], index, all) => (
      [letter, letter === 'k' ? paint : pick(colours, index / all.length)]
    )));
    stage.inFront.push((canvas, { topOf }) => {
      const { x, y } = topOf(HERO);
      canvas.sprite({ rows: sign.rows, colours: paints }, { x, y: Math.max(14, y - 10 - share * 8) }, { density });
    });
  });
  return together(ghost, effect(sparks(COLOURS.arcane, 12, 26, { gravity: -6, up: 0.9 }), 900));
}

/** The hero is thrown back and falls. */
export function thrownBack(way = -34): Act {
  return inTurn(
    together(hurt(), inTurn(
      { lasts: 420, run: (stage, ms) => {
        const one = stage.actors[HERO];
        const share = ms / 420;
        one.x += way * share;
        one.y += 20 * 4 * share * (1 - share) - 15 * share;
        one.angle += Math.sign(way) * 90 * share;
      } },
      wait(350),
      move(HERO, { angle: 0, y: 0 }, 400),
    )),
  );
}
