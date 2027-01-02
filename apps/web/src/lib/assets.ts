import { rarityMeetsThreshold, type Rarity } from './rarity';

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export type UiIconName =
  | 'attack'
  | 'explore'
  | 'gold'
  | 'guild'
  | 'hp'
  | 'inventory'
  | 'rest'
  | 'scroll'
  | 'settings'
  | 'turn'
  | 'xp';

export function uiIconSrc(name: UiIconName): string {
  return `/assets/ui/ui_${name}-pixelated-128.webp`;
}

export function skillIconSrc(skillType: string): string {
  return `/assets/skills/skill_${skillType}-pixelated-128.webp`;
}

export function zoneImageSrc(zoneName: string): string {
  const key = slugify(zoneName);
  return `/assets/zones/zone_${key}.webp`;
}

export function resourceImageSrc(resourceType: string): string {
  const key = slugify(resourceType);
  return `/assets/resources/resource_${key}-pixelated-128.webp`;
}

const itemNameOverrides: Record<string, string> = {
  // Seeded / common names that don't have 1:1 assets
  'leather_cap': 'iron_helmet',
  'cleansing_potion': 'antivenom_potion',
  'focused_mana_potion': 'mana_potion',
  'supreme_mana_potion': 'greater_mana_potion',
  'kessas_training_sword': 'wooden_sword',
  'kessas_training_bow': 'oak_shortbow',
  'kessas_training_staff': 'oak_staff',
  'goblin_hoarders_crown': 'goblin_kings_crown',
};

export function itemImageSrc(itemName: string, itemType: string): string {
  const keyRaw = slugify(itemName);
  const key = itemNameOverrides[keyRaw] ?? keyRaw;

  if (itemType === 'resource') {
    return `/assets/resources/resource_${key}-pixelated-128.webp`;
  }

  if (itemType === 'consumable') {
    return `/assets/consumables/consumable_${key}-pixelated-128.webp`;
  }

  // weapon/armor + other equipables
  return `/assets/items/item_${key}-pixelated-128.webp`;
}

/** Every affix has a folder with a picture of each monster, because "goblin_shaman" is also a monster of its own. */
export function monsterImageSrc(monsterName: string, prefix?: string | null): string {
  const folder = prefix ? `${prefix}/` : '';
  return `/assets/monsters/${folder}monster_${slugify(monsterName)}-pixelated-128.webp`;
}

/** The combat moves that use up an item, and so look like it */
const POTION_MOVES: Record<string, string> = {
  use_hp_potion: 'Health Potion',
  use_stamina_potion: 'Stamina Potion',
  use_mana_potion: 'Mana Potion',
  use_cleanse_potion: 'Antivenom Potion',
  use_resist_potion: 'Resist Potion',
  use_elixir_of_power: 'Elixir of Power',
};

/** They are drawn with a blade, and once more with an arrow and with a magic bolt. */
const WEAPON_ATTACKS = ['light_attack', 'normal_attack', 'heavy_attack'];

export function moveImageSrc(actionId: string, weapon?: 'bow' | 'staff'): string {
  const potion = POTION_MOVES[actionId];
  if (potion) return itemImageSrc(potion, 'consumable');
  const version = weapon && WEAPON_ATTACKS.includes(actionId) ? `_${weapon}` : '';
  return `/assets/moves/move_${actionId}${version}-pixelated-128.webp`;
}

/** A piece of equipment as the hero of the fight screen wears it, drawn by scripts/hero-gear/build.ts. */
export function heroGearSrc(itemName: string): string {
  return `/assets/hero/hero_${slugify(itemName)}.webp`;
}

/** The chest of a camp is wooden, and golden from the rarity of a camp with three rooms on. */
export function chestImageSrc(rarity: Rarity, isOpen: boolean): string {
  const material = rarityMeetsThreshold(rarity, 'rare') ? 'gold' : 'wood';
  return `/assets/chests/chest_${material}${isOpen ? '_open' : ''}-pixelated-128.webp`;
}

/** Somebody or something from the road scenes, all poses side by side, drawn by scripts/monster-art/scenes.py. */
export function sceneImageSrc(name: string): string {
  return `/assets/scenes/scene_${name}.webp`;
}

const DUNGEON_BACKGROUNDS = [
  zoneImageSrc('Cave Entrance'),
  zoneImageSrc('Deep Mines'),
  zoneImageSrc('Crystal Caverns'),
  zoneImageSrc('Sunken Ruins'),
  '/assets/screens/screen_expedition_spider_nest_boss.webp',
];
const FLOORS_PER_BACKGROUND = 5;

/** The endless dungeon leads deeper under the ground every few floors, and ends up in the last of its pictures. */
export function dungeonFloorImageSrc(floor: number): string {
  const depth = Math.floor((floor - 1) / FLOORS_PER_BACKGROUND);
  return DUNGEON_BACKGROUNDS[Math.min(depth, DUNGEON_BACKGROUNDS.length - 1)];
}

const SCREEN_BACKGROUNDS = new Set([
  'arena', 'arena_fight', 'casino', 'equipment', 'forge', 'guild', 'inventory', 'training',
]);

const CRAFTING_SKILLS = new Set([
  'weaponsmithing', 'armorsmithing', 'leatherworking', 'tailoring',
  'alchemy', 'refining', 'tanning', 'weaving', 'jewelcrafting',
]);

export interface ExpeditionContext {
  theme: string;
  isBossRoom: boolean;
}

export function raidBackgroundSrc({ theme, isBossRoom }: ExpeditionContext): string {
  return `/assets/screens/screen_expedition_${theme}${isBossRoom ? '_boss' : ''}.webp`;
}

export function screenBackgroundSrc(
  screen: string,
  activeCraftingSkill?: string,
  expeditionContext?: ExpeditionContext,
): string | undefined {
  if ((screen === 'guild' || screen === 'raids') && expeditionContext) {
    return raidBackgroundSrc(expeditionContext);
  }
  if (screen === 'crafting' && activeCraftingSkill && CRAFTING_SKILLS.has(activeCraftingSkill)) {
    return `/assets/screens/screen_${activeCraftingSkill}.webp`;
  }
  if (screen === 'dungeon') return '/assets/screens/screen_expedition_spider_nest.webp';
  if (SCREEN_BACKGROUNDS.has(screen)) {
    return `/assets/screens/screen_${screen}.webp`;
  }
  return undefined;
}
