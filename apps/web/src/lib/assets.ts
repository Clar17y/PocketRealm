import { MOVE_IMAGES } from './moveImages.constants';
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
  'vanguard_helm': 'dark_iron_helm',
  'vanguard_cuirass': 'dark_iron_platemail',
  'vanguard_gauntlets': 'dark_iron_gauntlets',
  'vanguard_greaves': 'dark_iron_greaves',
  'vanguard_sabatons': 'dark_iron_boots',
  'sharpshooter_hood': 'croc_scale_cap',
  'sharpshooter_vest': 'croc_scale_vest',
  'sharpshooter_bracers': 'croc_scale_gloves',
  'sharpshooter_leggings': 'croc_scale_leggings',
  'sharpshooter_treads': 'croc_scale_boots',
  'arcanist_circlet': 'cursed_hood',
  'arcanist_robes': 'cursed_garb',
  'arcanist_wraps': 'cursed_gloves',
  'arcanist_trousers': 'cursed_pants',
  'arcanist_slippers': 'cursed_slippers',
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

export function monsterImageSrc(monsterName: string): string {
  const key = slugify(monsterName);
  return `/assets/monsters/monster_${key}-pixelated-128.webp`;
}

export function moveImageSrc(actionId: string): string {
  return `/assets/${MOVE_IMAGES[actionId] ?? 'ui/ui_attack'}-pixelated-128.webp`;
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
