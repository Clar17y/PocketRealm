import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@pocketrealm/shared', async () => import('../../../shared/src/index'));

import { findInvalidGameNumbers, ORIGINAL_GAME_NUMBERS, type GameNumberKey } from '@pocketrealm/shared';
import { getGearDropTables } from './drops';
import { getAllMobFamilies } from './families';
import { ITEM_FLAVOR_TEXT } from './flavorText';
import { IDS } from './ids';
import { getAllItemTemplates } from './items';
import { getAllMobTemplates } from './mobs';
import { getAllRecipes } from './recipes';

const items = getAllItemTemplates();
const mobs = getAllMobTemplates();
const itemsById = new Map(items.map((item) => [item.id, item]));
const mobsById = new Map(mobs.map((mob) => [mob.id, mob]));

const gearDrops = getGearDropTables().map((drop) => ({
  mob: mobsById.get(drop.mobTemplateId)!,
  item: itemsById.get(drop.itemTemplateId)!,
}));

const readMigration = (name: string) => readFileSync(
  resolve(process.cwd(), 'prisma', 'migrations', name, 'migration.sql'),
  'utf8',
);

const unquote = (text: string) => text.replaceAll("''", "'");
const itemKey = (item: { name: string; tier: number }) => `${item.name} (${item.tier})`;
const itemsByKey = new Map(items.map((item) => [itemKey(item), item]));

/** The old and new stats of items in a migration, and the level that they need if the migration changes that too. */
const readItemStats = (sql: string) => (
  [...sql.matchAll(/^ {2}\('(.+?)', (\d), '(\{.*?\})', '(\{.*?\})'(?:, (\d+))?\),?$/gm)]
    .map(([, name, tier, oldStats, baseStats, requiredLevel]) => ({
      key: itemKey({ name: unquote(name), tier: Number(tier) }),
      oldStats: JSON.parse(oldStats),
      baseStats: JSON.parse(baseStats),
      requiredLevel: Number(requiredLevel),
    }))
);

/** The new values of shared numbers in a migration. They have to be allowed and to replace the original values. */
function readNewNumbers(sql: string): Record<string, number> {
  const rows = [...sql.matchAll(/^ {2}\('([\w.]+)', ([\d.]+), ([\d.]+)\),?$/gm)];
  for (const [, key, oldValue] of rows) {
    expect(Number(oldValue), key).toBe(ORIGINAL_GAME_NUMBERS[key as GameNumberKey]);
  }

  const values = Object.fromEntries(rows.map(([, key, , value]) => [key, Number(value)]));
  expect(findInvalidGameNumbers({ ...ORIGINAL_GAME_NUMBERS, ...values })).toEqual([]);
  return values;
}

describe('gear drops', () => {
  it('give every ordinary mob one piece of each kind that its own level allows', () => {
    for (const mob of mobs) {
      const gear = gearDrops.filter((drop) => drop.mob.id === mob.id).map((drop) => drop.item);
      const kinds = gear.map((item) => {
        if (item.slot === 'main_hand' || item.slot === 'off_hand') return item.slot;
        return item.weightClass ?? 'jewelry';
      });
      const offHand = mob.level >= 12 ? ['off_hand'] : [];

      expect(kinds, mob.name).toEqual(
        mob.isBoss || mob.isExpeditionMob ? [] : ['heavy', 'medium', 'light', 'main_hand', 'jewelry', ...offHand],
      );
      expect(Math.max(0, ...gear.map((item) => item.requiredLevel)), mob.name).toBeLessThanOrEqual(mob.level);
    }
  });

  it('hold all gear that everybody can craft, and nothing else', () => {
    const craftable = getAllRecipes()
      .filter((recipe) => !recipe.isAdvanced && !recipe.soulbound)
      .map((recipe) => itemsById.get(recipe.resultTemplateId)!)
      .filter((item) => item.slot && item.slot !== 'backpack')
      .map((item) => item.name);

    expect(new Set(gearDrops.map((drop) => drop.item.name))).toEqual(new Set(craftable));
  });
});

describe('armor tiers', () => {
  it.each(['heavy', 'medium', 'light'])('%s armor never stops less in a better tier', (weightClass) => {
    const chests = [1, 2, 3, 4, 5].map((tier) => (
      itemsById.get(IDS.arm[`t${tier}_${weightClass}_chest` as keyof typeof IDS.arm])!.baseStats
    ));

    for (const stat of ['armor', 'magicDefence'] as const) {
      const values = chests.map((stats) => stats[stat] ?? 0);
      expect(values, stat).toEqual([...values].sort((a, b) => a - b));
    }
  });
});

// Existing databases get the values of the seed from these migrations.
// If the seed changes again, a newer migration has to do that, and these tests should read the newer one.
describe('better balance migration', () => {
  const sql = readMigration('20261231060000_better_balance');

  it('gives items the stats of the seed, or the ones that the next migration replaces', () => {
    // The next migration also renames one of the two crowns that had the same name.
    const rows = readItemStats(sql.replace("'Goblin King''s Crown', 5", "'Goblin Hoarder''s Crown', 5"));
    const replaced = new Map(readItemStats(readMigration('20270101170000_new_item_values')).map((row) => [row.key, row.oldStats]));

    expect(rows).toHaveLength(104);
    for (const { key, baseStats } of rows) {
      expect(baseStats, key).toEqual(replaced.get(key) ?? itemsByKey.get(key)?.baseStats);
    }
  });

  it('gives mobs the health and damage of the seed', () => {
    const rows = [...sql.matchAll(/^ {2}\('(.+?)', (true|false), \d+, \d+, \d+, (\d+), (\d+), (\d+)\),?$/gm)];

    expect(rows).toHaveLength(48);
    for (const [, name, isExpeditionMob, hp, damageMin, damageMax] of rows) {
      const mob = mobs.find((entry) => entry.name === name && entry.isExpeditionMob === (isExpeditionMob === 'true'));
      expect(mob, name).toMatchObject({ hp: Number(hp), damageMin: Number(damageMin), damageMax: Number(damageMax) });
    }
  });

  it('gives mobs the gear drops of the seed, together with the migration of the jewellery sets', () => {
    const newerSql = readMigration('20270101220000_add_jewellery_sets');
    const replaced = new Map([...newerSql.matchAll(/^ {2}\('([^']+)', (\d+), '([^']+)', '([^']+)'\),?$/gm)]
      .map(([, mob, level, oldName, name]) => [`${mob} (${level}): ${oldName}`, `${mob} (${level}): ${name}`]));
    const added = [...newerSql.matchAll(/^ {2}\('([^']+)', (\d+), '([^']+)'\),?$/gm)]
      .map(([, mob, level, name]) => `${mob} (${level}): ${name}`);
    const rows = [...sql.matchAll(/^ {2}\('(.+?)', (\d+), ARRAY\['(.+?)'\]\),?$/gm)]
      .flatMap(([, mob, level, names]) => names.split("', '").map((name) => `${mob} (${level}): ${name}`));

    expect(rows).toEqual(expect.arrayContaining([...replaced.keys()]));
    expect([...rows.map((row) => replaced.get(row) ?? row), ...added].sort())
      .toEqual(gearDrops.map(({ mob, item }) => `${mob.name} (${mob.level}): ${item.name}`).sort());

    for (const text of [sql, newerSql]) {
      const [, dropChance, minQuantity, maxQuantity] = text.match(/"item"\."id", ([\d.]+), (\d+), (\d+)$/m)!.map(Number);
      for (const drop of getGearDropTables()) {
        expect(drop).toMatchObject({ dropChance, minQuantity, maxQuantity });
      }
    }
  });

  it('gives four shared numbers new values', () => {
    expect(readNewNumbers(sql)).toEqual({
      'EXPLORATION_CONSTANTS.TRAVEL_AMBUSH_CHANCE_PER_TURN': 0.03,
      'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1': 15,
      'EQUIPMENT_CONSTANTS.ARMOR_ATTRIBUTE_PER_LEVEL': 0.75,
      'EQUIPMENT_CONSTANTS.WEAPON_ATTRIBUTE_PER_LEVEL': 0.5,
    });
  });
});

describe('stat rules migration', () => {
  it('turns every rule on', () => {
    expect(readNewNumbers(readMigration('20270101160000_turn_on_stat_rules'))).toEqual({
      'HP_CONSTANTS.HP_PER_VITALITY': 3,
      'HP_CONSTANTS.HP_PER_LEVEL': 1,
      'HP_CONSTANTS.REST_HEAL_SHARE': 0.024,
      'CHARACTER_CONSTANTS.CRIT_CHANCE_PER_LUCK': 0.015,
      'CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK': 1,
      'COMBAT_CONSTANTS.GLANCING_BLOW_DAMAGE': 0.5,
      'WORLD_EVENT_CONSTANTS.BOSS_ATTACKS_CAN_MISS': 1,
      'WORLD_EVENT_CONSTANTS.BOSS_DAMAGE_MULTIPLIER': 1.5,
      'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT': 5,
      'CHARACTER_CONSTANTS.REGEN_PER_SPIRIT': 0.3,
      'CHARACTER_CONSTANTS.DOUBLE_HIT_CHANCE_PER_SPEED': 0.0125,
      'CHARACTER_CONSTANTS.INITIATIVE_PER_SPEED': 0.5,
      'CHARACTER_CONSTANTS.FIND_BONUS_PER_PERCEPTION': 0.03,
    });
  });
});

describe('new item values migration', () => {
  const sql = readMigration('20270101170000_new_item_values');

  it('gives items the stats and the level of the seed', () => {
    const rows = readItemStats(sql);

    expect(rows).toHaveLength(92);
    for (const { key, baseStats, requiredLevel } of rows) {
      expect(itemsByKey.get(key), key).toMatchObject({ requiredLevel });
      expect(itemsByKey.get(key)?.baseStats, key).toEqual(baseStats);
    }
  });

  it('takes the weight class from every reward for a family of mobs', () => {
    const list = sql.match(/SET "weight_class" = NULL\nWHERE "tier" = 5 AND "name" IN \((.+?)\);/s)![1];
    const names = [...list.matchAll(/'((?:[^']|'')+)'/g)].map(([, name]) => unquote(name));

    expect(names).toHaveLength(12);
    for (const name of names) {
      expect(itemsByKey.get(itemKey({ name, tier: 5 })), name).toMatchObject({ weightClass: null });
    }
  });

  it('gives items the texts of the seed', () => {
    const rows = [...sql.matchAll(/^ {2}\('((?:[^']|'')+)', '([A-Z](?:[^']|'')+)'\),?$/gm)];

    expect(rows).toHaveLength(21);
    for (const [, name, text] of rows) {
      expect(ITEM_FLAVOR_TEXT[unquote(name)], name).toBe(unquote(text));
    }
  });
});

describe('jewellery sets migration', () => {
  const sql = readMigration('20270101220000_add_jewellery_sets');
  const orNull = (value: string) => (value === 'NULL' ? null : value.slice(1, -1));

  it('adds nine items of the seed', () => {
    const rows = [...sql.matchAll(
      /^ {2}\('([^']+)', '(weapon|armor)', (NULL|'\w+'), '(\w+)', (\d), '(\{.+?\})', (NULL|'\w+'), (\d+), (\d+), (\d+),\n {4}'((?:[^']|'')+)'\),?$/gm,
    )];

    expect(rows).toHaveLength(9);
    for (const [, name, itemType, weightClass, slot, tier, baseStats, requiredSkill, requiredLevel, maxDurability, sellPrice, text] of rows) {
      const item = itemsByKey.get(itemKey({ name, tier: Number(tier) }));
      expect(item, name).toMatchObject({
        itemType,
        weightClass: orNull(weightClass),
        slot,
        requiredSkill: orNull(requiredSkill),
        requiredLevel: Number(requiredLevel),
        maxDurability: Number(maxDurability),
        sellPrice: Number(sellPrice),
      });
      expect(item?.baseStats, name).toEqual(JSON.parse(baseStats));
      expect(ITEM_FLAVOR_TEXT[name], name).toBe(unquote(text));
    }
  });

  it('adds their recipes as the seed has them', () => {
    const idOf = (name: string) => items.find((item) => item.name === name)!.id;
    const familyIds = new Map(getAllMobFamilies().map((family) => [family.name, family.id]));
    const recipes = new Map(getAllRecipes().map((recipe) => [recipe.resultTemplateId, recipe]));
    const rows = [...sql.matchAll(/^ {2}\('([^']+)', '(\w+)', (\d+), (\d+), (\d+), (NULL|'[^']+'), '(\{.+?\})'\),?$/gm)];

    expect(rows).toHaveLength(9);
    for (const [, name, skillType, requiredLevel, turnCost, xpReward, familyName, materials] of rows) {
      const family = orNull(familyName);
      expect(recipes.get(idOf(name)), name).toEqual({
        id: expect.any(String),
        skillType,
        requiredLevel: Number(requiredLevel),
        resultTemplateId: idOf(name),
        turnCost: Number(turnCost),
        xpReward: Number(xpReward),
        materials: Object.entries(JSON.parse(materials)).map(([material, quantity]) => ({ templateId: idOf(material), quantity })),
        isAdvanced: family !== null,
        soulbound: family !== null,
        mobFamilyId: family && familyIds.get(family),
      });
    }
  });

  it('turns the sets on', () => {
    expect(readNewNumbers(sql)).toEqual({
      'JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS': 2,
      'JEWELLERY_SET_CONSTANTS.MIGHT_BIG_BONUS': 6,
      'JEWELLERY_SET_CONSTANTS.STONE_SMALL_BONUS': 6,
      'JEWELLERY_SET_CONSTANTS.STONE_BIG_BONUS': 20,
      'JEWELLERY_SET_CONSTANTS.WIND_SMALL_BONUS': 1,
      'JEWELLERY_SET_CONSTANTS.WIND_BIG_BONUS': 4,
      'JEWELLERY_SET_CONSTANTS.FORTUNE_SMALL_BONUS': 2,
      'JEWELLERY_SET_CONSTANTS.FORTUNE_BIG_BONUS': 8,
    });
  });
});

describe('road scenes migration', () => {
  it('lets explorations and journeys bring scenes', () => {
    expect(readNewNumbers(readMigration('20270102000000_turn_on_road_scenes'))).toEqual({
      'EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN': 0.0002,
      'EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN': 0.0005,
    });
  });
});
