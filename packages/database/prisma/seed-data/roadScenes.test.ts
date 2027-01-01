import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getAllMobFamilies, getAllMobFamilyMembers, getAllZoneMobFamilies } from './families';
import { IDS } from './ids';
import { getAllMobTemplates } from './mobs';
import { getAllResourceNodes } from './resources';

interface Scene {
  key: string;
  zones?: string[];
  after_scene?: string;
  after_option?: string;
  options: Array<{
    key: string;
    later?: true;
    outcomes: Array<{ camp?: string; effect?: { family?: string; resource?: string } }>;
  }>;
}

const MIGRATIONS = resolve(process.cwd(), 'prisma', 'migrations');
/** By their keys, so that the last version counts if a later migration changes a scene. */
const scenes = [...new Map(
  readdirSync(MIGRATIONS)
    .sort()
    .map((name) => resolve(MIGRATIONS, name, 'migration.sql'))
    .filter(existsSync)
    .flatMap((file): Scene[] => JSON.parse(/\$scenes\$(.*)\$scenes\$/s.exec(readFileSync(file, 'utf8'))?.[1] ?? '[]'))
    .map((scene) => [scene.key, scene]),
).values()];

const families = getAllMobFamilies();
const mobs = new Map(getAllMobTemplates().map((mob) => [mob.id, mob]));
const isWeak = (mobId: string, zoneId: string) => {
  const mob = mobs.get(mobId);
  return mob?.zoneId === zoneId && mob.explorationTier === 1;
};

/** Every season has its own copies of these zones, so scenes name them instead of their ids. */
const WILD_ZONES = new Map([
  ['Forest Edge', IDS.zones.forestEdge],
  ['Deep Forest', IDS.zones.deepForest],
  ['Cave Entrance', IDS.zones.caveEntrance],
  ['Ancient Grove', IDS.zones.ancientGrove],
  ['Deep Mines', IDS.zones.deepMines],
  ['Whispering Plains', IDS.zones.whisperingPlains],
  ['Haunted Marsh', IDS.zones.hauntedMarsh],
  ['Crystal Caverns', IDS.zones.crystalCaverns],
  ['Sunken Ruins', IDS.zones.sunkenRuins],
]);

describe.each(scenes.map((scene) => [scene.key, scene] as const))('the road scene %s', (_key, scene) => {
  const zones = scene.zones?.map((name) => [name, WILD_ZONES.get(name)] as const) ?? [...WILD_ZONES];
  const outcomes = scene.options.flatMap((option) => option.outcomes);

  it('takes place in wild zones where everything that it names lives or grows', () => {
    for (const [zone, zoneId] of zones) {
      expect(zoneId, zone).toBeDefined();
      const familyIds = getAllZoneMobFamilies().filter((entry) => entry.zoneId === zoneId).map((entry) => entry.mobFamilyId);
      const familyNames = families.filter(({ id }) => familyIds.includes(id)).map(({ name }) => name);
      const resources = getAllResourceNodes().filter((node) => node.zoneId === zoneId).map((node) => node.resourceType);

      for (const { camp, effect } of outcomes) {
        if (effect?.family) expect(familyNames, zone).toContain(effect.family);
        if (effect?.resource) expect(resources, zone).toContain(effect.resource);
        if (camp) {
          expect(familyNames, zone).toContain(camp);
          // A player who has just arrived meets only the first tier.
          const familyId = families.find(({ name }) => name === camp)!.id;
          const members = getAllMobFamilyMembers().filter((member) => member.mobFamilyId === familyId);
          expect(members.some((member) => isWeak(member.mobTemplateId, zoneId!)), `${camp} in ${zone}`).toBe(true);
        }
      }
    }
  });

  it('says of exactly those choices that they have a sequel which have one', () => {
    for (const { key, later } of scene.options) {
      const sequel = scenes.some((other) => other.after_scene === scene.key && other.after_option === key);
      expect(later ?? false, key).toBe(sequel);
    }
    if (scene.after_scene) {
      const earlier = scenes.find(({ key }) => key === scene.after_scene);
      expect(earlier?.options.map(({ key }) => key)).toContain(scene.after_option);
    }
  });
});
