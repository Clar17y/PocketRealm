import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RoadSceneOption, RoadSceneOutcome, RoadSceneResult } from '@pocketrealm/shared';
import { describe, expect, it } from 'vitest';
import { monsterImageSrc } from '@/lib/assets';
import { PixelCanvas } from '../../combat/animations/pixelCanvas';
import { STAGE, viewOf } from '../drawStage';
import { HERO_POSES } from '../heroPictures';
import { PAINTED } from '../paintedPictures';
import { SCENE_PICTURES } from '../pictures.constants';
import { stageAt } from '../play';
import type { Act, Actor, Picture, Sign, Staging } from '../roadScenes.types';
import { endOf, picturesOf } from '../signs';
import { STAGINGS } from '.';

interface Scene {
  key: string;
  options: Array<Omit<RoadSceneOption, 'outcomes'> & { outcomes: Array<RoadSceneOutcome & { text: string }> }>;
}

const MIGRATIONS = resolve(__dirname, '../../../../../../packages/database/prisma/migrations');
/** By their keys, so that the last version counts if a later migration changes a scene. */
const scenes = new Map(
  readdirSync(MIGRATIONS)
    .sort()
    .map((name) => resolve(MIGRATIONS, name, 'migration.sql'))
    .filter(existsSync)
    .flatMap((file): Scene[] => JSON.parse(/\$scenes\$([\s\S]*)\$scenes\$/.exec(readFileSync(file, 'utf8'))?.[1] ?? '[]'))
    .map((scene) => [scene.key, scene]),
);

/** What the server answers after such an outcome. At the limit the bank is full, and no health can be won or lost any more. */
function resultOf(
  { text, gold = 0, turns = 0, health = 0, cache, camp, effect }: RoadSceneOutcome & { text: string },
  isAtLimit = false,
): RoadSceneResult {
  return {
    text, gold, turnsWon: isAtLimit ? 0 : turns, health: isAtLimit ? 0 : health * 100,
    cache: cache ? { materials: [{ itemTemplateId: 'iron', name: 'Iron Ore', quantity: 2 }], soulboundItem: null } : null,
    camp: camp ? { siteName: `Camp of ${camp}`, totalMobs: 5 } : null,
    effect: effect ? { title: effect.title, effectType: effect.type, effectValue: effect.value } : null,
    turns: { timeToCapMs: isAtLimit && turns ? null : 1000 },
    stateUpdates: { hp: { currentHp: isAtLimit && health < 0 ? 1 : 100, maxHp: 100 } },
  } as RoadSceneResult;
}

function signsOf({ gold, turnsWon, health, cache, camp, effect }: RoadSceneResult): Sign[] {
  const shown: Record<Sign, unknown> = { gold, turnsWon, health, cache, camp, effect };
  return (Object.keys(shown) as Sign[]).filter((sign) => shown[sign]);
}

const SQUARE: Picture = { width: 20, height: 40, pixels: new Uint32Array(800).fill(0xffffffff), foot: { x: 10, y: 40 }, looks: -1 };

/** Everybody who is seen in a scene with one of its ends, in every pose. It also draws everything that flies and is said. */
function play(staging: Staging, end?: { act: Act; result: RoadSceneResult }) {
  const signs = new Set<Sign>();
  const seen = new Map<string, Actor>();
  const canvas = new PixelCanvas(STAGE.width, STAGE.height);
  const moments = (lasts: number) => Array.from({ length: Math.ceil(lasts / 250) + 1 }, (_, index) => Math.min(index * 250, lasts));
  const stages = end
    ? moments(end.act.lasts).map((ms) => stageAt(staging, { ms, openingMs: Infinity, end: { ...end, ms } }))
    : moments(staging.opening.lasts).map((ms) => stageAt(staging, { ms, openingMs: ms }));
  for (const stage of stages) {
    const actors = Object.values(stage.actors);
    const view = viewOf(stage, new Map(actors.map(({ picture }) => [picture, Array<Picture>(20).fill(SQUARE)])));
    for (const draw of [...stage.behind, ...stage.inFront]) draw(canvas, view);
    for (const actor of actors) {
      if (actor.density > 0) seen.set(`${actor.picture}, ${actor.pose}`, actor);
      expect([actor.x, actor.y, actor.angle, actor.scale, actor.density].every(Number.isFinite), actor.picture).toBe(true);
    }
    for (const sign of stage.signs) signs.add(sign);
  }
  return { signs, seen: [...seen.values()] };
}

function expectKnown(seen: readonly Actor[], { cast, more = [] }: Staging, result: RoadSceneResult | null = null): void {
  const loaded = [...Object.values(cast).map(({ picture }) => picture), ...more, ...picturesOf(result)];
  for (const { picture, pose } of seen) {
    expect(loaded, 'the pictures that are loaded').toContain(picture);
    const poses = picture === 'hero' ? HERO_POSES : SCENE_PICTURES[picture]?.poses;
    if (poses) expect(poses, picture).toContain(pose);
    else if (!PAINTED[picture] && !picture.includes(':')) {
      expect(existsSync(resolve(__dirname, '../../../../public', `.${monsterImageSrc(picture)}`)), picture).toBe(true);
    }
  }
}

it('has a staging for every scene', () => {
  expect(Object.keys(STAGINGS).sort()).toEqual([...scenes.keys()].sort());
});

describe.each([...scenes])('%s', (key, { options }) => {
  const staging = STAGINGS[key]!;

  it('begins with everybody in their place', () => {
    expectKnown(play(staging).seen, staging);
    expect(staging.opening.lasts).toBeLessThan(5000);
  });

  it('has an end for every option, and for no other', () => {
    expect(Object.keys(staging.ends).sort()).toEqual(options.map((option) => option.key).sort());
  });

  it.each(options.map((option) => [option.key, option] as const))('shows what "%s" brings', (_key, option) => {
    const results = option.outcomes.map((outcome) => resultOf(outcome));
    const acts = results.map((result) => endOf(staging, option, result));
    expect(new Set(acts).size, 'an end of its own for every outcome').toBe(results.length);
    const atLimit = option.outcomes.map((outcome) => endOf(staging, option, resultOf(outcome, true)));
    expect(atLimit.every((act, index) => act === acts[index]), 'the same ends when turns and health stay as they are').toBe(true);
    for (const [index, result] of results.entries()) {
      const act = acts[index]!;
      const { signs, seen } = play(staging, { act, result });
      expect([...signs].sort(), result.text).toEqual(signsOf(result).sort());
      expectKnown(seen, staging, result);
      expect(act.lasts, result.text).toBeLessThan(8000);
    }
  });
});
