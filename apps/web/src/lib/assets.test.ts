import { existsSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { getAllMobPrefixes } from '@pocketrealm/shared';
import { EXPEDITION_THEMES } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { getAllItemTemplates } from '../../../../packages/database/prisma/seed-data/items';
import { getAllMobTemplates } from '../../../../packages/database/prisma/seed-data/mobs';
import { getAllResourceNodes } from '../../../../packages/database/prisma/seed-data/resources';
import { companionGear } from '../components/raids/companionGear.constants';
import {
  uiIconSrc,
  skillIconSrc,
  zoneImageSrc,
  resourceImageSrc,
  itemImageSrc,
  monsterImageSrc,
  moveImageSrc,
  heroGearSrc,
  chestImageSrc,
  screenBackgroundSrc,
} from './assets';

/** The names whose picture is not in public/, so that a failed test says which ones to draw. */
function namesWithoutPicture(pictures: { name: string; src: string }[]): string[] {
  return pictures
    .filter(({ src }) => !existsSync(path.join(process.cwd(), 'public', src)))
    .map(({ name }) => name);
}

describe('uiIconSrc', () => {
  it('returns correct path', () => {
    expect(uiIconSrc('attack')).toBe('/assets/ui/ui_attack-pixelated-128.webp');
    expect(uiIconSrc('gold')).toBe('/assets/ui/ui_gold-pixelated-128.webp');
  });
});

describe('skillIconSrc', () => {
  it('returns correct path for skill type', () => {
    expect(skillIconSrc('melee')).toBe('/assets/skills/skill_melee-pixelated-128.webp');
    expect(skillIconSrc('mining')).toBe('/assets/skills/skill_mining-pixelated-128.webp');
  });
});

describe('zoneImageSrc', () => {
  it('slugifies zone name', () => {
    expect(zoneImageSrc('Dark Forest')).toBe('/assets/zones/zone_dark_forest.webp');
  });

  it('handles special characters', () => {
    expect(zoneImageSrc("Dragon's Lair")).toBe('/assets/zones/zone_dragons_lair.webp');
  });
});

describe('resourceImageSrc', () => {
  it('returns correct resource path', () => {
    expect(resourceImageSrc('Iron Ore')).toBe('/assets/resources/resource_iron_ore-pixelated-128.webp');
  });

  it('has a picture for every resource node', () => {
    const pictures = getAllResourceNodes().map(({ resourceType }) => ({ name: resourceType, src: resourceImageSrc(resourceType) }));
    expect(namesWithoutPicture(pictures)).toEqual([]);
  });
});

describe('itemImageSrc', () => {
  it('routes weapon/armor to items path', () => {
    expect(itemImageSrc('Iron Sword', 'weapon')).toBe('/assets/items/item_iron_sword-pixelated-128.webp');
  });

  it('routes resource to resources path', () => {
    expect(itemImageSrc('Iron Ore', 'resource')).toBe('/assets/resources/resource_iron_ore-pixelated-128.webp');
  });

  it('routes consumable to consumables path', () => {
    expect(itemImageSrc('Health Potion', 'consumable')).toBe('/assets/consumables/consumable_health_potion-pixelated-128.webp');
  });

  it('applies name overrides', () => {
    expect(itemImageSrc('Leather Cap', 'armor')).toBe('/assets/items/item_iron_helmet-pixelated-128.webp');
  });

  it('resolves wooden sword to its own asset', () => {
    expect(itemImageSrc('Wooden Sword', 'weapon')).toBe('/assets/items/item_wooden_sword-pixelated-128.webp');
  });

  it('handles apostrophes in names', () => {
    expect(itemImageSrc("King's Blade", 'weapon')).toBe('/assets/items/item_kings_blade-pixelated-128.webp');
  });

  it('has a picture for every item', () => {
    const pictures = getAllItemTemplates().map(({ name, itemType }) => ({ name, src: itemImageSrc(name, itemType) }));
    expect(namesWithoutPicture(pictures)).toEqual([]);
  });
});

describe('monsterImageSrc', () => {
  it('slugifies monster name', () => {
    expect(monsterImageSrc('Forest Spider')).toBe('/assets/monsters/monster_forest_spider-pixelated-128.webp');
    expect(monsterImageSrc('Goblin', 'shaman')).toBe('/assets/monsters/shaman/monster_goblin-pixelated-128.webp');
  });

  it('has a picture for every monster, also those of the guild expeditions', () => {
    const expeditionMobs = EXPEDITION_THEMES.flatMap((theme) => [
      ...theme.trash, ...theme.elites, theme.miniBoss, ...theme.miniBossAdds, theme.casterAdd, theme.finalBoss.mob, theme.regularAdd,
    ]);
    const pictures = [...getAllMobTemplates(), ...expeditionMobs].map(({ name }) => ({ name, src: monsterImageSrc(name) }));
    expect(namesWithoutPicture(pictures)).toEqual([]);
  });

  it('has a picture of every monster with every affix, which those of the guild expeditions never have', () => {
    const pictures = getAllMobTemplates().filter(({ isExpeditionMob }) => !isExpeditionMob).flatMap(({ name }) => (
      getAllMobPrefixes().map(({ key, displayName }) => ({ name: `${displayName} ${name}`, src: monsterImageSrc(name, key) }))
    ));
    // scripts/monster-art/texts.py writes the orders for missing ones.
    expect(namesWithoutPicture(pictures)).toEqual([]);
  });
});

describe('moveImageSrc', () => {
  it('has a picture of its own for every move', () => {
    const pictures = Object.keys(BASE_ACTION_DEFINITIONS).map((id) => ({ name: id, src: moveImageSrc(id) }));
    expect(namesWithoutPicture(pictures)).toEqual([]);
    expect(new Set(pictures.map(({ src }) => src)).size).toBe(pictures.length);
  });

  it('has other pictures of the three ordinary attacks for bows and staffs, and of nothing else', () => {
    const pictures = Object.keys(BASE_ACTION_DEFINITIONS).flatMap((id) => (
      (['bow', 'staff'] as const).map((weapon) => ({ name: `${id} ${weapon}`, src: moveImageSrc(id, weapon) }))
    ));
    expect(namesWithoutPicture(pictures)).toEqual([]);
    expect(pictures.filter(({ src }) => /_(bow|staff)-/.test(src)).map(({ name }) => name)).toEqual([
      'light_attack bow', 'light_attack staff', 'normal_attack bow', 'normal_attack staff', 'heavy_attack bow', 'heavy_attack staff',
    ]);
  });
});

describe('heroGearSrc', () => {
  it('has a picture of every item that the hero can be seen in', () => {
    const unseen = ['ring', 'neck', 'charm', 'backpack'];
    const names = getAllItemTemplates().filter(({ slot }) => slot && !unseen.includes(slot)).map(({ name }) => name);
    const linen = ['head', 'chest', 'gloves', 'legs', 'boots'].map((slot) => `linen ${slot}`);
    const pictures = [...names, ...linen, 'body'].map((name) => ({ name, src: heroGearSrc(name) }));
    // Missing ones are drawn by scripts/hero-gear/build.ts.
    expect(namesWithoutPicture(pictures)).toEqual([]);
  });

  it('has a picture of everything that the companions of a raid wear', () => {
    const outfits = ['torvin', 'ysolde', 'tamsin', 'corvin', 'ragna', 'nim'].map((id) => companionGear(id, 'damage'));
    expect(new Set(outfits).size).toBe(outfits.length);
    const pictures = outfits.flatMap((gear) => Object.values(gear)).map((name = '') => ({ name, src: heroGearSrc(name) }));
    expect(namesWithoutPicture(pictures)).toEqual([]);
  });
});

describe('chestImageSrc', () => {
  it('has a picture of every chest, closed and open', () => {
    const rarities = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
    const pictures = rarities.flatMap((rarity) => [false, true].map((isOpen) => ({ name: rarity, src: chestImageSrc(rarity, isOpen) })));
    expect(namesWithoutPicture(pictures)).toEqual([]);
    expect(new Set(pictures.map(({ src }) => src)).size).toBe(4);
  });
});

describe('screenBackgroundSrc', () => {
  it('returns arena background', () => {
    expect(screenBackgroundSrc('arena')).toBe('/assets/screens/screen_arena.webp');
  });

  it('has a picture of the arena for fights', () => {
    expect(namesWithoutPicture([{ name: 'arena_fight', src: screenBackgroundSrc('arena_fight') ?? '' }])).toEqual([]);
  });

  it('returns forge background', () => {
    expect(screenBackgroundSrc('forge')).toBe('/assets/screens/screen_forge.webp');
  });

  it('returns guild background', () => {
    expect(screenBackgroundSrc('guild')).toBe('/assets/screens/screen_guild.webp');
  });

  it('has a picture of every raid for both screens that show one, with and without its boss', () => {
    const pictures = EXPEDITION_THEMES.flatMap(({ id, name }) => [false, true].flatMap((isBossRoom) =>
      ['guild', 'raids'].map((screen) => (
        { name, src: screenBackgroundSrc(screen, undefined, { theme: id, isBossRoom }) ?? 'none' }
      ))));
    expect(namesWithoutPicture(pictures)).toEqual([]);
  });

  it('returns equipment background', () => {
    expect(screenBackgroundSrc('equipment')).toBe('/assets/screens/screen_equipment.webp');
  });

  it('returns inventory background', () => {
    expect(screenBackgroundSrc('inventory')).toBe('/assets/screens/screen_inventory.webp');
  });

  it('returns crafting background for active skill', () => {
    expect(screenBackgroundSrc('crafting', 'weaponsmithing')).toBe('/assets/screens/screen_weaponsmithing.webp');
    expect(screenBackgroundSrc('crafting', 'alchemy')).toBe('/assets/screens/screen_alchemy.webp');
    expect(screenBackgroundSrc('crafting', 'jewelcrafting')).toBe('/assets/screens/screen_jewelcrafting.webp');
  });

  it('returns undefined for screens without specific backgrounds', () => {
    expect(screenBackgroundSrc('skills')).toBeUndefined();
    expect(screenBackgroundSrc('bestiary')).toBeUndefined();
    expect(screenBackgroundSrc('zones')).toBeUndefined();
    expect(screenBackgroundSrc('settings')).toBeUndefined();
  });

  it('returns undefined for zone-art screens (handled separately)', () => {
    expect(screenBackgroundSrc('explore')).toBeUndefined();
    expect(screenBackgroundSrc('combat')).toBeUndefined();
    expect(screenBackgroundSrc('home')).toBeUndefined();
    expect(screenBackgroundSrc('gathering')).toBeUndefined();
    expect(screenBackgroundSrc('rest')).toBeUndefined();
  });

  it('returns expedition theme background when context provided', () => {
    expect(screenBackgroundSrc('guild', undefined, { theme: 'spider_nest', isBossRoom: false }))
      .toBe('/assets/screens/screen_expedition_spider_nest.webp');
  });

  it('returns expedition boss background for boss room', () => {
    expect(screenBackgroundSrc('guild', undefined, { theme: 'wolf_pack', isBossRoom: true }))
      .toBe('/assets/screens/screen_expedition_wolf_pack_boss.webp');
  });

  it('returns default guild background when no expedition context', () => {
    expect(screenBackgroundSrc('guild')).toBe('/assets/screens/screen_guild.webp');
  });
});
