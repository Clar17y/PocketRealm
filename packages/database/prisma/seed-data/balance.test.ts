import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@pocketrealm/shared', async () => import('../../../shared/src/index'));

import { findInvalidGameNumbers, ORIGINAL_GAME_NUMBERS, type GameNumberKey } from '@pocketrealm/shared';
import { getGearDropTables } from './drops';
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
      const kinds = gear.map((item) => item.weightClass ?? (item.slot === 'main_hand' ? 'weapon' : 'jewelry'));

      expect(kinds, mob.name).toEqual(
        mob.isBoss || mob.isExpeditionMob ? [] : ['heavy', 'medium', 'light', 'weapon', 'jewelry'],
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

// Existing databases get the values of the seed from this migration.
// If the seed changes again, a newer migration has to do that, and these tests should read the newer one.
describe('better balance migration', () => {
  const sql = readMigration('20261231060000_better_balance');
  const unquote = (text: string) => text.replaceAll("''", "'");

  it('gives items the stats of the seed', () => {
    const rows = [...sql.matchAll(/^ {2}\('(.+?)', (\d), '\{.*?\}', '(\{.*?\})'\),?$/gm)];

    expect(rows).toHaveLength(104);
    for (const [, name, tier, stats] of rows) {
      const item = items.find((entry) => entry.name === unquote(name) && entry.tier === Number(tier));
      expect(item?.baseStats, name).toEqual(JSON.parse(stats));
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

  it('gives mobs the gear drops of the seed', () => {
    const rows = [...sql.matchAll(/^ {2}\('(.+?)', (\d+), ARRAY\['(.+?)'\]\),?$/gm)]
      .flatMap(([, mob, level, names]) => names.split("', '").map((name) => `${mob} (${level}): ${name}`));

    expect(rows).toEqual(gearDrops.map(({ mob, item }) => `${mob.name} (${mob.level}): ${item.name}`));

    const [, dropChance, minQuantity, maxQuantity] = sql.match(/"item"\."id", ([\d.]+), (\d+), (\d+)$/m)!.map(Number);
    for (const drop of getGearDropTables()) {
      expect(drop).toMatchObject({ dropChance, minQuantity, maxQuantity });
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
