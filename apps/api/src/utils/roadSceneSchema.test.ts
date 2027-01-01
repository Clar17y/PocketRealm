import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { roadSceneSchema } from './roadSceneSchema';

/** The columns as Prisma returns them. */
function toRow(scene: Record<string, unknown>) {
  return {
    key: scene.key,
    title: scene.title,
    text: scene.text,
    place: scene.place ?? null,
    zones: scene.zones ?? [],
    afterScene: scene.after_scene ?? null,
    afterOption: scene.after_option ?? null,
    options: scene.options,
  };
}

const MIGRATIONS = resolve(__dirname, '../../../../packages/database/prisma/migrations');
const scenes: Array<Record<string, unknown>> = readdirSync(MIGRATIONS)
  .map((name) => resolve(MIGRATIONS, name, 'migration.sql'))
  .filter(existsSync)
  .flatMap((file) => JSON.parse(/\$scenes\$(.*)\$scenes\$/s.exec(readFileSync(file, 'utf8'))?.[1] ?? '[]'));

describe('the scenes in the migrations', () => {
  it.each(scenes.map((scene) => [scene.key, scene]))('%s is understood', (_key, scene) => {
    expect(roadSceneSchema.safeParse(toRow(scene)).error).toBeUndefined();
  });
});

describe('roadSceneSchema', () => {
  const outcome = { chance: 100, text: 'Nothing happens.' };
  const effect = { title: 'Luck', type: 'yield_up', value: 0.2, hours: 24 };
  const parse = (...options: object[]) => roadSceneSchema.safeParse(toRow({
    key: 'kettle', title: 'The Kettle', text: 'A kettle.', options: [{ key: 'leave', label: 'Walk on', outcomes: [outcome] }, ...options],
  }));

  it('tells which decision a scene follows from', () => {
    const scene = { ...toRow(scenes[0]!), afterScene: 'kettle', afterOption: 'steal' };
    expect(roadSceneSchema.parse(scene).after).toEqual({ scene: 'kettle', option: 'steal' });
    expect(roadSceneSchema.parse({ ...scene, afterScene: null, afterOption: null }).after).toBeNull();
  });

  it.each([
    ['only one option', []],
    ['chances that do not add up', [{ key: 'a', label: 'A', outcomes: [{ ...outcome, chance: 90 }] }]],
    ['a loss of gold that nobody has to agree to', [{ key: 'a', label: 'A', outcomes: [{ ...outcome, gold: -5 }] }]],
    ['an effect that no server applies', [{ key: 'a', label: 'A', outcomes: [{ ...outcome, effect: { ...effect, type: 'drop_rate_up' } }] }]],
    ['something newer', [{ key: 'a', label: 'A', outcomes: [{ ...outcome, wings: 2 }] }]],
  ])('refuses %s', (_what, options) => {
    expect(parse({ key: 'b', label: 'B', outcomes: [{ ...outcome, effect }] }).success).toBe(true);
    expect(parse(...options).success).toBe(false);
  });

  it('refuses a scene that a player without gold, turns or skill could never end', () => {
    const scene = toRow(scenes[0]!);
    const paid = { key: 'a', label: 'A', cost: { turns: 5 }, outcomes: [outcome] };
    const skilled = { key: 'b', label: 'B', needs: { skill: 'mining', level: 5 }, outcomes: [outcome] };
    expect(roadSceneSchema.safeParse({ ...scene, options: [paid, skilled] }).success).toBe(false);
  });
});
