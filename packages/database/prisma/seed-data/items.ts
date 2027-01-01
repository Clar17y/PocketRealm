import { IDS } from './ids';
import {
  BUFF_POTION_CONSTANTS,
  POTION_CONSTANTS,
  STARTER_LOADOUT,
  type ExpeditionSetId,
  type WeightClass,
} from '@pocketrealm/shared';

type ConsumableEffectJson = {
  type: 'heal_flat' | 'heal_percent' | 'restore_stamina' | 'restore_mana' | 'cleanse_magic_dot' | 'buff_attack' | 'buff_defence';
  value: number;
  duration?: number;
};

type ItemRow = {
  id: string;
  name: string;
  itemType: string;
  slot?: string;
  tier: number;
  weightClass?: string;
  setId?: string;
  baseStats?: Record<string, number>;
  requiredSkill?: string;
  requiredLevel?: number;
  maxDurability?: number;
  stackable?: boolean;
  consumableEffect?: ConsumableEffectJson;
  sellPrice?: number;
};

// Helper: build item template row with defaults
function it(row: ItemRow) {
  return {
    id: row.id,
    name: row.name,
    itemType: row.itemType,
    slot: row.slot ?? null,
    tier: row.tier,
    weightClass: row.weightClass ?? null,
    setId: row.setId ?? null,
    baseStats: row.baseStats ?? {},
    requiredSkill: row.requiredSkill ?? null,
    requiredLevel: row.requiredLevel ?? 1,
    maxDurability: row.maxDurability ?? 100,
    stackable: row.stackable ?? false,
    consumableEffect: row.consumableEffect ?? null,
    sellPrice: row.sellPrice ?? null,
  };
}

/** The same power for every fighting style */
function power(value: number) {
  return { attack: value, rangedPower: value, magicPower: value };
}

function resource(id: string, name: string, tier: number) {
  return it({ id, name, itemType: 'resource', tier, stackable: true, maxDurability: 0, sellPrice: tier * 1 });
}

function consumable(id: string, name: string, tier: number, effect?: ConsumableEffectJson) {
  return it({ id, name, itemType: 'consumable', tier, stackable: true, maxDurability: 0, consumableEffect: effect, sellPrice: tier * 2 });
}

// ── Raw Resources ────────────────────────────────────────────────────────────

const rawResources = [
  // Ores
  resource(IDS.res.copperOre, 'Copper Ore', 1),
  resource(IDS.res.tinOre, 'Tin Ore', 2),
  resource(IDS.res.ironOre, 'Iron Ore', 3),
  resource(IDS.res.sandstone, 'Sandstone', 3),
  resource(IDS.res.darkIronOre, 'Dark Iron Ore', 4),
  resource(IDS.res.mithrilOre, 'Mithril Ore', 4),
  resource(IDS.res.ancientOre, 'Ancient Ore', 5),
  // Logs
  resource(IDS.res.oakLog, 'Oak Log', 1),
  resource(IDS.res.mapleLog, 'Maple Log', 2),
  resource(IDS.res.fungalWood, 'Fungal Wood', 2),
  resource(IDS.res.elderwoodLog, 'Elderwood Log', 3),
  resource(IDS.res.willowLog, 'Willow Log', 3),
  resource(IDS.res.bogwoodLog, 'Bogwood Log', 4),
  resource(IDS.res.crystalWood, 'Crystal Wood', 4),
  resource(IDS.res.petrifiedWood, 'Petrified Wood', 5),
  // Herbs
  resource(IDS.res.forestSage, 'Forest Sage', 1),
  resource(IDS.res.moonpetal, 'Moonpetal', 2),
  resource(IDS.res.caveMoss, 'Cave Moss', 2),
  resource(IDS.res.starbloom, 'Starbloom', 3),
  resource(IDS.res.glowcapMushroom, 'Glowcap Mushroom', 3),
  resource(IDS.res.windbloom, 'Windbloom', 3),
  resource(IDS.res.gravemoss, 'Gravemoss', 4),
  resource(IDS.res.shimmerFern, 'Shimmer Fern', 4),
  resource(IDS.res.abyssalKelp, 'Abyssal Kelp', 5),
];

// ── Raw Gems (gathering crit drops) ──────────────────────────────────────────

const rawGems = [
  // Mining gems (T1-T5)
  resource(IDS.gems.roughRuby, 'Rough Ruby', 1),
  resource(IDS.gems.roughSapphire, 'Rough Sapphire', 2),
  resource(IDS.gems.roughEmerald, 'Rough Emerald', 3),
  resource(IDS.gems.roughDiamond, 'Rough Diamond', 4),
  resource(IDS.gems.roughOpal, 'Rough Opal', 5),
  // Foraging gems (T1-T5)
  resource(IDS.gems.rawAmber, 'Raw Amber', 1),
  resource(IDS.gems.rawPearl, 'Raw Pearl', 2),
  resource(IDS.gems.rawJade, 'Raw Jade', 3),
  resource(IDS.gems.rawMoonstone, 'Raw Moonstone', 4),
  resource(IDS.gems.rawStarcrystal, 'Raw Starcrystal', 5),
  // Woodcutting gems (T1-T5)
  resource(IDS.gems.treeResin, 'Tree Resin', 1),
  resource(IDS.gems.fossilizedSap, 'Fossilized Sap', 2),
  resource(IDS.gems.crystalBark, 'Crystal Bark', 3),
  resource(IDS.gems.heartwoodGem, 'Heartwood Gem', 4),
  resource(IDS.gems.ancientAmber, 'Ancient Amber', 5),
];

// ── Cut Gems (refined from raw gems) ────────────────────────────────────────

const cutGems = [
  // Mining
  resource(IDS.gems.cutRuby, 'Cut Ruby', 1),
  resource(IDS.gems.cutSapphire, 'Cut Sapphire', 2),
  resource(IDS.gems.cutEmerald, 'Cut Emerald', 3),
  resource(IDS.gems.cutDiamond, 'Cut Diamond', 4),
  resource(IDS.gems.cutOpal, 'Cut Opal', 5),
  // Foraging
  resource(IDS.gems.cutAmber, 'Cut Amber', 1),
  resource(IDS.gems.cutPearl, 'Cut Pearl', 2),
  resource(IDS.gems.cutJade, 'Cut Jade', 3),
  resource(IDS.gems.cutMoonstone, 'Cut Moonstone', 4),
  resource(IDS.gems.cutStarcrystal, 'Cut Starcrystal', 5),
  // Woodcutting
  resource(IDS.gems.cutResin, 'Cut Resin', 1),
  resource(IDS.gems.cutSap, 'Cut Sap', 2),
  resource(IDS.gems.cutBark, 'Cut Bark', 3),
  resource(IDS.gems.cutHeartwood, 'Cut Heartwood', 4),
  resource(IDS.gems.cutAncientAmber, 'Cut Ancient Amber', 5),
];

// ── Jewellery Equipment ─────────────────────────────────────────────────────

// Luck gives crits, so this jewellery has no crit chance of its own.
const jewellery = [
  // Tier 1
  it({ id: IDS.jewel.copperRing, name: 'Copper Ring', itemType: 'armor', slot: 'ring', tier: 1, requiredLevel: 1, baseStats: { luck: 1 }, maxDurability: 60, sellPrice: 1 * 12 }),
  it({ id: IDS.jewel.copperPendant, name: 'Copper Pendant', itemType: 'armor', slot: 'neck', tier: 1, requiredLevel: 1, baseStats: { health: 2, luck: 1 }, maxDurability: 60, sellPrice: 1 * 12 }),
  it({ id: IDS.jewel.copperCharm, name: 'Copper Charm', itemType: 'armor', slot: 'charm', tier: 1, requiredLevel: 1, baseStats: { luck: 1, dodge: 1 }, maxDurability: 60, sellPrice: 1 * 12 }),
  // Tier 2
  it({ id: IDS.jewel.ironBand, name: 'Iron Band', itemType: 'armor', slot: 'ring', tier: 2, requiredLevel: 5, baseStats: { luck: 1, accuracy: 2 }, maxDurability: 80, sellPrice: 2 * 12 }),
  it({ id: IDS.jewel.ironChain, name: 'Iron Chain', itemType: 'armor', slot: 'neck', tier: 2, requiredLevel: 5, baseStats: { health: 4, luck: 1 }, maxDurability: 80, sellPrice: 2 * 12 }),
  it({ id: IDS.jewel.ironTalisman, name: 'Iron Talisman', itemType: 'armor', slot: 'charm', tier: 2, requiredLevel: 5, baseStats: { luck: 1, dodge: 2 }, maxDurability: 80, sellPrice: 2 * 12 }),
  // Tier 3
  it({ id: IDS.jewel.darkIronRing, name: 'Dark Iron Ring', itemType: 'armor', slot: 'ring', tier: 3, requiredLevel: 12, baseStats: { luck: 2, accuracy: 3 }, maxDurability: 100, sellPrice: 3 * 12 }),
  it({ id: IDS.jewel.darkIronAmulet, name: 'Dark Iron Amulet', itemType: 'armor', slot: 'neck', tier: 3, requiredLevel: 12, baseStats: { health: 7, luck: 1, accuracy: 1 }, maxDurability: 100, sellPrice: 3 * 12 }),
  it({ id: IDS.jewel.darkIronCharm, name: 'Dark Iron Charm', itemType: 'armor', slot: 'charm', tier: 3, requiredLevel: 12, baseStats: { luck: 1, dodge: 3 }, maxDurability: 100, sellPrice: 3 * 12 }),
  // Tier 4
  it({ id: IDS.jewel.mithrilRing, name: 'Mithril Ring', itemType: 'armor', slot: 'ring', tier: 4, requiredLevel: 20, baseStats: { luck: 2, accuracy: 4, critDamage: 0.05 }, maxDurability: 120, sellPrice: 4 * 12 }),
  it({ id: IDS.jewel.mithrilNecklace, name: 'Mithril Necklace', itemType: 'armor', slot: 'neck', tier: 4, requiredLevel: 20, baseStats: { health: 9, luck: 2, accuracy: 2 }, maxDurability: 120, sellPrice: 4 * 12 }),
  it({ id: IDS.jewel.mithrilTalisman, name: 'Mithril Talisman', itemType: 'armor', slot: 'charm', tier: 4, requiredLevel: 20, baseStats: { luck: 1, dodge: 4, critDamage: 0.05 }, maxDurability: 120, sellPrice: 4 * 12 }),
  // Tier 5
  it({ id: IDS.jewel.ancientRing, name: 'Ancient Ring', itemType: 'armor', slot: 'ring', tier: 5, requiredLevel: 28, baseStats: { luck: 3, accuracy: 5, critDamage: 0.1 }, maxDurability: 150, sellPrice: 5 * 12 }),
  it({ id: IDS.jewel.ancientAmulet, name: 'Ancient Amulet', itemType: 'armor', slot: 'neck', tier: 5, requiredLevel: 28, baseStats: { health: 12, luck: 2, accuracy: 3 }, maxDurability: 150, sellPrice: 5 * 12 }),
  it({ id: IDS.jewel.ancientCharm, name: 'Ancient Charm', itemType: 'armor', slot: 'charm', tier: 5, requiredLevel: 28, baseStats: { luck: 2, dodge: 5, critDamage: 0.1 }, maxDurability: 150, sellPrice: 5 * 12 }),
];

// ── Processed Materials ──────────────────────────────────────────────────────

const processedMaterials = [
  // Ingots
  resource(IDS.proc.copperIngot, 'Copper Ingot', 1),
  resource(IDS.proc.tinIngot, 'Tin Ingot', 2),
  resource(IDS.proc.ironIngot, 'Iron Ingot', 3),
  resource(IDS.proc.cutStone, 'Cut Stone', 3),
  resource(IDS.proc.darkIronIngot, 'Dark Iron Ingot', 4),
  resource(IDS.proc.mithrilIngot, 'Mithril Ingot', 4),
  resource(IDS.proc.ancientIngot, 'Ancient Ingot', 5),
  // Planks
  resource(IDS.proc.oakPlank, 'Oak Plank', 1),
  resource(IDS.proc.maplePlank, 'Maple Plank', 2),
  resource(IDS.proc.fungalPlank, 'Fungal Plank', 2),
  resource(IDS.proc.elderwoodPlank, 'Elderwood Plank', 3),
  resource(IDS.proc.willowPlank, 'Willow Plank', 3),
  resource(IDS.proc.bogwoodPlank, 'Bogwood Plank', 4),
  resource(IDS.proc.crystalPlank, 'Crystal Plank', 4),
  resource(IDS.proc.petrifiedPlank, 'Petrified Plank', 5),
];

// ── Mob Drop Materials ───────────────────────────────────────────────────────

const mobDropMaterials = [
  // Tier 1
  resource(IDS.drop.ratPelt, 'Rat Pelt', 1),
  resource(IDS.drop.boarHide, 'Boar Hide', 1),
  resource(IDS.drop.spiderSilk, 'Spider Silk', 1),
  resource(IDS.drop.ratTail, 'Rat Tail', 1),
  resource(IDS.drop.boarTusk, 'Boar Tusk', 1),
  // Tier 2
  resource(IDS.drop.wolfPelt, 'Wolf Pelt', 2),
  resource(IDS.drop.banditCloth, 'Bandit Cloth', 2),
  resource(IDS.drop.wolfFang, 'Wolf Fang', 2),
  resource(IDS.drop.ancientBark, 'Ancient Bark', 2),
  resource(IDS.drop.batWing, 'Bat Wing', 2),
  resource(IDS.drop.goblinRag, 'Goblin Rag', 2),
  resource(IDS.drop.batFang, 'Bat Fang', 2),
  resource(IDS.drop.stolenCoin, 'Stolen Coin', 2),
  resource(IDS.drop.crudeGemstone, 'Crude Gemstone', 2),
  // Tier 3
  resource(IDS.drop.faeSilk, 'Fae Silk', 3),
  resource(IDS.drop.dryadThread, 'Dryad Thread', 3),
  resource(IDS.drop.spriteDust, 'Sprite Dust', 3),
  resource(IDS.drop.pixieWing, 'Pixie Wing', 3),
  resource(IDS.drop.crawlerChitin, 'Crawler Chitin', 3),
  resource(IDS.drop.roughGem, 'Rough Gem', 3),
  resource(IDS.drop.stolenOre, 'Stolen Ore', 3),
  resource(IDS.drop.crystalShard, 'Crystal Shard', 3),
  resource(IDS.drop.wargHide, 'Warg Hide', 3),
  resource(IDS.drop.harpyFeather, 'Harpy Feather', 3),
  resource(IDS.drop.harpyTalon, 'Harpy Talon', 3),
  // Tier 4
  resource(IDS.drop.crocHide, 'Croc Hide', 4),
  resource(IDS.drop.hydraScale, 'Hydra Scale', 4),
  resource(IDS.drop.witchCloth, 'Witch Cloth', 4),
  resource(IDS.drop.wraithEssence, 'Wraith Essence', 4),
  resource(IDS.drop.boneFragment, 'Bone Fragment', 4),
  resource(IDS.drop.bogHeart, 'Bog Heart', 4),
  resource(IDS.drop.cutGem, 'Cut Gem', 4),
  resource(IDS.drop.goblinGold, 'Goblin Gold', 4),
  resource(IDS.drop.darkCrystal, 'Dark Crystal', 4),
  // Tier 5
  resource(IDS.drop.nagaScale, 'Naga Scale', 5),
  resource(IDS.drop.spectralSilk, 'Spectral Silk', 5),
  resource(IDS.drop.oozeResidue, 'Ooze Residue', 5),
  resource(IDS.drop.eldritchFragment, 'Eldritch Fragment', 5),
  resource(IDS.drop.lichDust, 'Lich Dust', 5),
  resource(IDS.drop.nagaPearl, 'Naga Pearl', 5),
  resource(IDS.drop.ancientRelic, 'Ancient Relic', 5),
];

// ── Processed Leather/Cloth ──────────────────────────────────────────────────

const processedLeather = [
  resource(IDS.leather.ratLeather, 'Rat Leather', 1),
  resource(IDS.leather.boarLeather, 'Boar Leather', 1),
  resource(IDS.leather.silkCloth, 'Silk Cloth', 1),
  resource(IDS.leather.wolfLeather, 'Wolf Leather', 2),
  resource(IDS.leather.batLeather, 'Bat Leather', 2),
  resource(IDS.leather.wovenCloth, 'Woven Cloth', 2),
  resource(IDS.leather.wargLeather, 'Warg Leather', 3),
  resource(IDS.leather.chitinPlate, 'Chitin Plate', 3),
  resource(IDS.leather.faeFabric, 'Fae Fabric', 3),
  resource(IDS.leather.crocLeather, 'Croc Leather', 4),
  resource(IDS.leather.scaleMail, 'Scale Mail', 4),
  resource(IDS.leather.cursedFabric, 'Cursed Fabric', 4),
  resource(IDS.leather.etherealCloth, 'Ethereal Cloth', 4),
  resource(IDS.leather.nagaLeather, 'Naga Leather', 5),
  resource(IDS.leather.spectralFabric, 'Spectral Fabric', 5),
];

// ── Consumables ──────────────────────────────────────────────────────────────

const consumables = [
  consumable(IDS.pots.minorHealthPotion, 'Minor Health Potion', 1, { type: 'heal_flat', value: POTION_CONSTANTS.MINOR_HEALTH_HEAL }),
  consumable(IDS.pots.healthPotion, 'Health Potion', 2, { type: 'heal_flat', value: POTION_CONSTANTS.HEALTH_HEAL }),
  consumable(IDS.pots.antivenomPotion, 'Cleansing Potion', 2, { type: 'cleanse_magic_dot', value: 1 }),
  consumable(IDS.pots.greaterHealthPotion, 'Greater Health Potion', 3, { type: 'heal_flat', value: POTION_CONSTANTS.GREATER_HEALTH_HEAL }),
  consumable(IDS.pots.resistPotion, 'Resist Potion', 4, { type: 'buff_defence', value: BUFF_POTION_CONSTANTS.RESIST_DEFENCE_BONUS, duration: BUFF_POTION_CONSTANTS.RESIST_DURATION }),
  consumable(IDS.pots.elixirOfPower, 'Elixir of Power', 5, { type: 'buff_attack', value: BUFF_POTION_CONSTANTS.ELIXIR_ATTACK_PERCENT, duration: BUFF_POTION_CONSTANTS.ELIXIR_DURATION }),
  // Stamina potions
  consumable(IDS.pots.minorStaminaPotion, 'Minor Stamina Potion', 1, { type: 'restore_stamina', value: POTION_CONSTANTS.MINOR_STAMINA_RESTORE }),
  consumable(IDS.pots.staminaPotion, 'Stamina Potion', 2, { type: 'restore_stamina', value: POTION_CONSTANTS.STAMINA_RESTORE }),
  consumable(IDS.pots.greaterStaminaPotion, 'Greater Stamina Potion', 3, { type: 'restore_stamina', value: POTION_CONSTANTS.GREATER_STAMINA_RESTORE }),
  // Mana potions
  consumable(IDS.pots.minorManaPotion, 'Minor Mana Potion', 1, { type: 'restore_mana', value: POTION_CONSTANTS.MINOR_MANA_RESTORE }),
  consumable(IDS.pots.manaPotion2, 'Mana Potion', 2, { type: 'restore_mana', value: POTION_CONSTANTS.MANA_RESTORE_T2 }),
  consumable(IDS.pots.manaPotion3, 'Focused Mana Potion', 3, { type: 'restore_mana', value: POTION_CONSTANTS.MANA_RESTORE_T3 }),
  consumable(IDS.pots.manaPotion, 'Greater Mana Potion', 4, { type: 'restore_mana', value: POTION_CONSTANTS.MANA_RESTORE }),
  consumable(IDS.pots.greaterManaPotion, 'Supreme Mana Potion', 5, { type: 'restore_mana', value: POTION_CONSTANTS.GREATER_MANA_RESTORE }),
];

// ── Weapons ──────────────────────────────────────────────────────────────────

function weapon(
  id: string,
  name: string,
  tier: number,
  skill: 'melee' | 'ranged' | 'magic',
  level: number,
  stats: Record<string, number>,
) {
  return it({
    id,
    name,
    itemType: 'weapon',
    slot: 'main_hand',
    tier,
    requiredSkill: skill,
    requiredLevel: level,
    baseStats: stats,
    maxDurability: 50 + tier * 20,
    sellPrice: tier * 10,
  });
}

const weapons = [
  // Tier 1
  weapon(IDS.wep.woodenSword, 'Wooden Sword', 1, 'melee', 1, { attack: 4 }),
  weapon(IDS.wep.oakShortbow, 'Oak Shortbow', 1, 'ranged', 1, { rangedPower: 3 }),
  weapon(IDS.wep.oakStaff, 'Oak Staff', 1, 'magic', 1, { magicPower: 5 }),
  weapon(IDS.wep.copperDagger, 'Copper Dagger', 1, 'melee', 3, { attack: 5, dodge: 1 }),
  // Starter weapons (granted by Kessa Ironweld during tutorial, soulbound)
  it({ id: STARTER_LOADOUT.starterWeaponIds.melee, name: "Kessa's Training Sword", itemType: 'weapon', slot: 'main_hand', tier: 1, requiredSkill: 'melee', requiredLevel: 1, baseStats: { attack: 4 }, maxDurability: 70, sellPrice: 0 }),
  it({ id: STARTER_LOADOUT.starterWeaponIds.ranged, name: "Kessa's Training Bow", itemType: 'weapon', slot: 'main_hand', tier: 1, requiredSkill: 'ranged', requiredLevel: 1, baseStats: { rangedPower: 3 }, maxDurability: 70, sellPrice: 0 }),
  it({ id: STARTER_LOADOUT.starterWeaponIds.magic, name: "Kessa's Training Staff", itemType: 'weapon', slot: 'main_hand', tier: 1, requiredSkill: 'magic', requiredLevel: 1, baseStats: { magicPower: 5 }, maxDurability: 70, sellPrice: 0 }),
  // Tier 2
  weapon(IDS.wep.tinSword, 'Tin Sword', 2, 'melee', 5, { attack: 8 }),
  weapon(IDS.wep.mapleLongbow, 'Maple Longbow', 2, 'ranged', 5, { rangedPower: 7 }),
  weapon(IDS.wep.mapleStaff, 'Maple Staff', 2, 'magic', 5, { magicPower: 10 }),
  weapon(IDS.wep.boarTuskMace, 'Boar Tusk Mace', 2, 'melee', 8, { attack: 10, armor: 1 }),
  weapon(IDS.wep.batWingCrossbow, 'Bat Wing Crossbow', 2, 'ranged', 8, { rangedPower: 9, dodge: 1 }),
  weapon(IDS.wep.goblinHexStaff, 'Goblin Hex Staff', 2, 'magic', 8, { magicPower: 13 }),
  // Tier 3
  weapon(IDS.wep.ironLongsword, 'Iron Longsword', 3, 'melee', 12, { attack: 14 }),
  weapon(IDS.wep.willowWarbow, 'Willow Warbow', 3, 'ranged', 12, { rangedPower: 15 }),
  weapon(IDS.wep.elderwoodStaff, 'Elderwood Staff', 3, 'magic', 12, { magicPower: 17 }),
  weapon(IDS.wep.crawlerFangBlade, 'Crawler Fang Blade', 3, 'melee', 16, { attack: 17, critChance: 0.03 }),
  weapon(IDS.wep.harpyTalonBow, 'Harpy Talon Bow', 3, 'ranged', 16, { rangedPower: 17, dodge: 2 }),
  weapon(IDS.wep.faeCrystalStaff, 'Fae Crystal Staff', 3, 'magic', 16, { magicPower: 21 }),
  // Tier 4
  weapon(IDS.wep.darkIronGreatsword, 'Dark Iron Greatsword', 4, 'melee', 20, { attack: 22 }),
  weapon(IDS.wep.bogwoodLongbow, 'Bogwood Longbow', 4, 'ranged', 20, { rangedPower: 27 }),
  weapon(IDS.wep.crystalStaffWep, 'Crystal Staff', 4, 'magic', 20, { magicPower: 28 }),
  weapon(IDS.wep.hydraFangSabre, 'Hydra Fang Sabre', 4, 'melee', 25, { attack: 26, critChance: 0.03 }),
  weapon(IDS.wep.wraithBow, 'Wraith Bow', 4, 'ranged', 25, { rangedPower: 31, critChance: 0.02 }),
  weapon(IDS.wep.witchsSceptre, "Witch's Sceptre", 4, 'magic', 25, { magicPower: 31, critChance: 0.03 }),
  // Tier 5
  weapon(IDS.wep.mithrilBlade, 'Mithril Blade', 5, 'melee', 30, { attack: 30 }),
  weapon(IDS.wep.ancientBow, 'Ancient Bow', 5, 'ranged', 30, { rangedPower: 35 }),
  weapon(IDS.wep.ancientStaff, 'Ancient Staff', 5, 'magic', 30, { magicPower: 32 }),
  weapon(IDS.wep.lichStaff, 'Lich Staff', 5, 'magic', 30, { magicPower: 34, critChance: 0.03 }),
];

// ── Armor (generated) ────────────────────────────────────────────────────────

// Stat scaling factors by slot relative to chest (1.0)
const SLOT_SCALE: Record<string, number> = {
  head: 0.8,
  chest: 1.0,
  legs: 0.9,
  boots: 0.6,
  gloves: 0.5,
  belt: 0.5,
};

/** What a piece gives if the chest piece gives `chestStats`: at least 1 of each stat */
function scaleStats(chestStats: Record<string, number>, slot: string): Record<string, number> {
  const scale = SLOT_SCALE[slot];
  return Object.fromEntries(Object.entries(chestStats).map(([stat, value]) => [stat, Math.max(1, Math.round(value * scale))]));
}

type ArmorTierDef = {
  tier: number;
  reqLevel: number;
  slots: string[];
  heavy: { prefix: string; chestName: string; stats: Record<string, number> };
  medium: { prefix: string; chestName: string; stats: Record<string, number> };
  light: { prefix: string; chestName: string; stats: Record<string, number> };
};

const SLOT_NAMES: Record<string, Record<string, string>> = {
  heavy: { head: 'Helm', chest: '', legs: 'Greaves', boots: 'Boots', gloves: 'Gauntlets', belt: 'Belt' },
  medium: { head: 'Cap', chest: '', legs: 'Leggings', boots: 'Boots', gloves: 'Gloves', belt: 'Belt' },
  light: { head: 'Hood', chest: '', legs: 'Pants', boots: 'Slippers', gloves: 'Gloves', belt: 'Belt' },
};

const armorTiers: ArmorTierDef[] = [
  {
    tier: 1,
    reqLevel: 1,
    slots: ['head', 'chest'],
    heavy: { prefix: 'Copper', chestName: 'Copper Chainmail', stats: { armor: 5 } },
    medium: { prefix: 'Boar Leather', chestName: 'Boar Leather Vest', stats: { armor: 3, dodge: 1 } },
    light: { prefix: 'Silk', chestName: 'Silk Robe', stats: { armor: 1, magicDefence: 2, dodge: 2 } },
  },
  {
    tier: 2,
    reqLevel: 5,
    slots: ['head', 'chest', 'legs'],
    heavy: { prefix: 'Tin Plate', chestName: 'Tin Plate Cuirass', stats: { armor: 8, magicDefence: 6, health: 5 } },
    medium: { prefix: 'Wolf Leather', chestName: 'Wolf Leather Vest', stats: { armor: 5, magicDefence: 1, dodge: 2 } },
    light: { prefix: 'Woven', chestName: 'Woven Tunic', stats: { armor: 2, magicDefence: 8, dodge: 2 } },
  },
  {
    tier: 3,
    reqLevel: 12,
    slots: ['head', 'chest', 'legs', 'boots', 'gloves'],
    heavy: { prefix: 'Iron', chestName: 'Iron Breastplate', stats: { armor: 13, magicDefence: 6, health: 3 } },
    medium: { prefix: 'Warg Hide', chestName: 'Warg Hide Coat', stats: { armor: 9, magicDefence: 2, dodge: 2, health: 2 } },
    light: { prefix: 'Fae Silk', chestName: 'Fae Silk Robe', stats: { armor: 4, magicDefence: 8, dodge: 2 } },
  },
  {
    tier: 4,
    reqLevel: 20,
    slots: ['head', 'chest', 'legs', 'boots', 'gloves', 'belt'],
    heavy: { prefix: 'Dark Iron', chestName: 'Dark Iron Platemail', stats: { armor: 20, magicDefence: 6, health: 2 } },
    medium: { prefix: 'Croc Scale', chestName: 'Croc Scale Vest', stats: { armor: 13, magicDefence: 3, dodge: 4 } },
    light: { prefix: 'Cursed', chestName: 'Cursed Garb', stats: { armor: 5, magicDefence: 11, dodge: 3, health: 1 } },
  },
  {
    tier: 5,
    reqLevel: 30,
    slots: ['head', 'chest', 'legs', 'boots', 'gloves', 'belt'],
    heavy: { prefix: 'Mithril', chestName: 'Mithril Warplate', stats: { armor: 26, magicDefence: 8, health: 9 } },
    medium: { prefix: 'Naga Scale', chestName: 'Naga Scale Armour', stats: { armor: 20, magicDefence: 3, dodge: 5, health: 3 } },
    light: { prefix: 'Spectral', chestName: 'Spectral Robe', stats: { armor: 6, magicDefence: 15, dodge: 5, health: 2 } },
  },
];

function generateArmor() {
  const items: ReturnType<typeof it>[] = [];
  for (const td of armorTiers) {
    for (const weight of ['heavy', 'medium', 'light'] as const) {
      const wDef = td[weight];
      for (const slot of td.slots) {
        const key = `t${td.tier}_${weight}_${slot}` as keyof typeof IDS.arm;
        const id = IDS.arm[key];
        if (!id) continue;

        // Name: chest uses special name, others use "prefix slotName"
        const name =
          slot === 'chest'
            ? wDef.chestName
            : `${wDef.prefix} ${SLOT_NAMES[weight][slot]}`;

        items.push(
          it({
            id,
            name,
            itemType: 'armor',
            slot,
            tier: td.tier,
            weightClass: weight,
            requiredLevel: td.reqLevel,
            baseStats: scaleStats(wDef.stats, slot),
            maxDurability: 60 + td.tier * 20,
            sellPrice: td.tier * 8,
          }),
        );
      }
    }
  }
  return items;
}

// ── Off-hands ────────────────────────────────────────────────────────────────

function offHand(id: string, name: string, tier: number, weightClass: WeightClass, requiredLevel: number, baseStats: Record<string, number>) {
  return it({
    id,
    name,
    itemType: 'armor',
    slot: 'off_hand',
    tier,
    weightClass,
    requiredLevel,
    baseStats,
    maxDurability: 60 + tier * 20,
    sellPrice: tier * 8,
  });
}

const offHands = [
  offHand(IDS.offHand.faeOrb, 'Fae Orb', 3, 'light', 12, { magicPower: 4, magicDefence: 4, health: 5 }),
  offHand(IDS.offHand.cursedGrimoire, 'Cursed Grimoire', 4, 'light', 20, { magicPower: 5, magicDefence: 6, health: 5 }),
  offHand(IDS.offHand.mithrilBulwark, 'Mithril Bulwark', 5, 'heavy', 30, { accuracy: 6, armor: 16, health: 10 }),
  offHand(IDS.offHand.nagaScaleBuckler, 'Naga Scale Buckler', 5, 'medium', 30, { accuracy: 14, armor: 10, health: 8 }),
  offHand(IDS.offHand.spectralGrimoire, 'Spectral Grimoire', 5, 'light', 30, { magicPower: 6, magicDefence: 8, health: 6 }),
];

// ── Advanced (Soulbound) Gear ────────────────────────────────────────────────

const advancedGear = [
  // Tier 1
  it({ id: IDS.adv.ratHideGloves, name: 'Rat Hide Gloves', itemType: 'armor', slot: 'gloves', tier: 1, weightClass: 'medium', requiredLevel: 1, baseStats: { health: 3, dodge: 1 }, maxDurability: 60, sellPrice: 0 }),
  it({ id: IDS.adv.spiderSilkBelt, name: 'Spider Silk Belt', itemType: 'armor', slot: 'belt', tier: 1, weightClass: 'light', requiredLevel: 1, baseStats: { health: 5, dodge: 1 }, maxDurability: 60, sellPrice: 0 }),
  it({ id: IDS.adv.boarHideBoots, name: 'Boar Hide Boots', itemType: 'armor', slot: 'boots', tier: 1, weightClass: 'medium', requiredLevel: 1, baseStats: { armor: 3, health: 4 }, maxDurability: 60, sellPrice: 0 }),
  it({ id: STARTER_LOADOUT.tutorialOffHandTemplateId, name: 'Wayfinder Buckler', itemType: 'armor', slot: 'off_hand', tier: 1, weightClass: 'medium', requiredLevel: 1, baseStats: { accuracy: 7, health: 4 }, maxDurability: 40, sellPrice: 0 }),
  // Tier 2
  it({ id: IDS.adv.wolfFangNecklace, name: 'Wolf Fang Necklace', itemType: 'armor', slot: 'neck', tier: 2, requiredLevel: 5, baseStats: { ...power(2), critChance: 0.03 }, maxDurability: 80, sellPrice: 0 }),
  it({ id: IDS.adv.banditsLuckyRing, name: "Bandit's Lucky Ring", itemType: 'armor', slot: 'ring', tier: 2, requiredLevel: 5, baseStats: { luck: 4, dodge: 1 }, maxDurability: 80, sellPrice: 0 }),
  it({ id: IDS.adv.ironbarkGloves, name: 'Ironbark Gloves', itemType: 'armor', slot: 'gloves', tier: 2, weightClass: 'heavy', requiredLevel: 5, baseStats: { armor: 4, magicDefence: 6, health: 3 }, maxDurability: 80, sellPrice: 0 }),
  it({ id: IDS.adv.batWingBoots, name: 'Bat Wing Boots', itemType: 'armor', slot: 'boots', tier: 2, weightClass: 'light', requiredLevel: 5, baseStats: { magicDefence: 3, dodge: 3 }, maxDurability: 80, sellPrice: 0 }),
  it({ id: IDS.adv.goblinTrinketCharm, name: 'Goblin Trinket Charm', itemType: 'armor', slot: 'charm', tier: 2, requiredLevel: 5, baseStats: { luck: 4, health: 8 }, maxDurability: 80, sellPrice: 0 }),
  it({ id: 'vex_wayfarer_aegis', name: 'Wayfarer Aegis', itemType: 'armor', slot: 'off_hand', tier: 2, weightClass: 'medium', requiredLevel: 8, baseStats: { accuracy: 8, armor: 3, health: 5 }, maxDurability: 100, sellPrice: 0 }),
  // Tier 3
  it({ id: IDS.adv.spriteDustRing, name: 'Sprite Dust Ring', itemType: 'armor', slot: 'ring', tier: 3, requiredLevel: 12, baseStats: { dodge: 2, luck: 1 }, maxDurability: 100, sellPrice: 0 }),
  it({ id: IDS.adv.faeCrown, name: 'Fae Crown', itemType: 'armor', slot: 'charm', tier: 3, requiredLevel: 12, baseStats: { magicDefence: 4, dodge: 3, health: 3 }, maxDurability: 100, sellPrice: 0 }),
  it({ id: IDS.adv.heartwoodShield, name: 'Heartwood Shield', itemType: 'armor', slot: 'off_hand', tier: 3, weightClass: 'heavy', requiredLevel: 12, baseStats: { accuracy: 5, armor: 8, health: 6 }, maxDurability: 100, sellPrice: 0 }),
  it({ id: IDS.adv.crystalCoreBelt, name: 'Crystal Core Belt', itemType: 'armor', slot: 'belt', tier: 3, weightClass: 'heavy', requiredLevel: 12, baseStats: { armor: 5, accuracy: 3, health: 7 }, maxDurability: 100, sellPrice: 0 }),
  it({ id: IDS.adv.chitinGauntlets, name: 'Chitin Gauntlets', itemType: 'armor', slot: 'gloves', tier: 3, weightClass: 'medium', requiredLevel: 12, baseStats: { rangedPower: 4, armor: 5, health: 2 }, maxDurability: 100, sellPrice: 0 }),
  it({ id: IDS.adv.wargRiderBelt, name: 'Warg Rider Belt', itemType: 'armor', slot: 'belt', tier: 3, weightClass: 'medium', requiredLevel: 12, baseStats: { rangedPower: 2, dodge: 1, health: 5 }, maxDurability: 100, sellPrice: 0 }),
  it({ id: IDS.adv.warlordsSignet, name: "Warlord's Signet", itemType: 'armor', slot: 'ring', tier: 3, requiredLevel: 12, baseStats: { ...power(3), critDamage: 0.1 }, maxDurability: 100, sellPrice: 0 }),
  it({ id: IDS.adv.windcallersCharm, name: "Windcaller's Charm", itemType: 'armor', slot: 'charm', tier: 3, requiredLevel: 12, baseStats: { dodge: 4, luck: 1 }, maxDurability: 100, sellPrice: 0 }),
  // Tier 4
  it({ id: IDS.adv.deathKnightsRing, name: "Death Knight's Ring", itemType: 'armor', slot: 'ring', tier: 4, requiredLevel: 20, baseStats: { ...power(4), critChance: 0.02 }, maxDurability: 120, sellPrice: 0 }),
  it({ id: IDS.adv.hydraScaleShield, name: 'Hydra Scale Shield', itemType: 'armor', slot: 'off_hand', tier: 4, weightClass: 'heavy', requiredLevel: 20, baseStats: { accuracy: 4, armor: 12, health: 8 }, maxDurability: 120, sellPrice: 0 }),
  it({ id: 'vex_spiritbound_aegis', name: 'Spiritbound Aegis', itemType: 'armor', slot: 'off_hand', tier: 4, weightClass: 'medium', requiredLevel: 16, baseStats: { accuracy: 9, armor: 5, health: 6 }, maxDurability: 140, sellPrice: 0 }),
  it({ id: IDS.adv.covenAmulet, name: 'Coven Amulet', itemType: 'armor', slot: 'neck', tier: 4, requiredLevel: 20, baseStats: { ...power(6), critChance: 0.02 }, maxDurability: 120, sellPrice: 0 }),
  it({ id: IDS.adv.stormCrystalCharm, name: 'Storm Crystal Charm', itemType: 'armor', slot: 'charm', tier: 4, requiredLevel: 20, baseStats: { ...power(6), critDamage: 0.15 }, maxDurability: 120, sellPrice: 0 }),
  it({ id: IDS.adv.diamondGolemBelt, name: 'Diamond Golem Belt', itemType: 'armor', slot: 'belt', tier: 4, weightClass: 'heavy', requiredLevel: 20, baseStats: { armor: 10, magicDefence: 5, health: 5 }, maxDurability: 120, sellPrice: 0 }),
  it({ id: IDS.adv.goblinKingsCrown, name: "Goblin King's Crown", itemType: 'armor', slot: 'head', tier: 4, weightClass: 'medium', requiredLevel: 20, baseStats: { rangedPower: 5, luck: 4, health: 6 }, maxDurability: 120, sellPrice: 0 }),
  it({ id: IDS.adv.golemBand, name: 'Golem Band', itemType: 'armor', slot: 'ring', tier: 4, requiredLevel: 20, baseStats: { health: 12 }, maxDurability: 120, sellPrice: 0 }),
  it({ id: IDS.adv.windsongNecklace, name: 'Windsong Necklace', itemType: 'armor', slot: 'neck', tier: 4, requiredLevel: 20, baseStats: { dodge: 3, health: 4 }, maxDurability: 120, sellPrice: 0 }),
  it({ id: IDS.adv.cloverPendant, name: 'Clover Pendant', itemType: 'armor', slot: 'neck', tier: 4, requiredLevel: 20, baseStats: { luck: 5, health: 8 }, maxDurability: 120, sellPrice: 0 }),
];

// ── Backpacks ───────────────────────────────────────────────────────────────

const backpacks = [
  it({ id: IDS.backpack.clothSatchel, name: 'Cloth Satchel', itemType: 'armor', slot: 'backpack', tier: 1, requiredLevel: 1, baseStats: { inventorySlots: 8 }, maxDurability: 0, sellPrice: 15 }),
  it({ id: IDS.backpack.reinforcedPack, name: 'Reinforced Pack', itemType: 'armor', slot: 'backpack', tier: 2, requiredLevel: 1, baseStats: { inventorySlots: 16 }, maxDurability: 0, sellPrice: 30 }),
  it({ id: IDS.backpack.travellerRucksack, name: "Traveller's Rucksack", itemType: 'armor', slot: 'backpack', tier: 3, requiredLevel: 1, baseStats: { inventorySlots: 24 }, maxDurability: 0, sellPrice: 45 }),
  it({ id: IDS.backpack.rangerHaversack, name: "Ranger's Haversack", itemType: 'armor', slot: 'backpack', tier: 4, requiredLevel: 1, baseStats: { inventorySlots: 32 }, maxDurability: 0, sellPrice: 60 }),
  it({ id: IDS.backpack.adventurerExpeditionPack, name: "Adventurer's Expedition Pack", itemType: 'armor', slot: 'backpack', tier: 5, requiredLevel: 1, baseStats: { inventorySlots: 40 }, maxDurability: 0, sellPrice: 75 }),
];

// ── Boss Trophy Materials ────────────────────────────────────────────────────

const bossTrophyMaterials = [
  resource(IDS.trophy.alphaWolfFang, 'Alpha Wolf Fang', 2),
  resource(IDS.trophy.spiritEssence, 'Spirit Essence', 4),
];

// ── Boss Equipment ──────────────────────────────────────────────────────────

const bossEquipment = [
  { ...weapon(IDS.bossGear.wolfsbaneBlade, 'Wolfsbane Blade', 2, 'melee', 8, { attack: 11, accuracy: 2, critChance: 0.02 }), maxDurability: 110, sellPrice: 0 },
  it({ id: IDS.bossGear.alphaPeltChest, name: 'Alpha Pelt Chest', itemType: 'armor', slot: 'chest', tier: 2, weightClass: 'medium', requiredLevel: 8, baseStats: { armor: 8, magicDefence: 1, health: 5, dodge: 2 }, maxDurability: 120, sellPrice: 0 }),
  { ...weapon(IDS.bossGear.spiritStaff, 'Spirit Staff', 4, 'magic', 16, { magicPower: 20, accuracy: 4, critChance: 0.04 }), maxDurability: 130, sellPrice: 0 },
  it({ id: IDS.bossGear.etherealRobes, name: 'Ethereal Robes', itemType: 'armor', slot: 'chest', tier: 4, weightClass: 'light', requiredLevel: 16, baseStats: { magicDefence: 12, health: 8, dodge: 3 }, maxDurability: 140, sellPrice: 0 }),
];

// ── Expedition Shop Gear ─────────────────────────────────────────────────────

const expeditionWeightClasses: Record<ExpeditionSetId, WeightClass> = {
  vanguard: 'heavy',
  sharpshooter: 'medium',
  arcanist: 'light',
};

// The names are the ones of EXPEDITION_SHOP_ITEMS.
function expeditionGearPiece(setId: ExpeditionSetId, slot: string, name: string, baseStats: Record<string, number>) {
  return it({
    id: `expedition_${setId}_${slot}`,
    name,
    itemType: 'armor',
    slot,
    tier: 4,
    weightClass: expeditionWeightClasses[setId],
    setId,
    requiredLevel: 20,
    baseStats,
    maxDurability: 140,
    sellPrice: 0,
  });
}

const expeditionGear = [
  expeditionGearPiece('vanguard', 'head', 'Vanguard Helm', { armor: 18, magicDefence: 6, health: 8 }),
  expeditionGearPiece('vanguard', 'chest', 'Vanguard Cuirass', { armor: 23, magicDefence: 7, health: 11 }),
  expeditionGearPiece('vanguard', 'gloves', 'Vanguard Gauntlets', { armor: 12, magicDefence: 4, health: 5 }),
  expeditionGearPiece('vanguard', 'legs', 'Vanguard Greaves', { armor: 21, magicDefence: 6, health: 9 }),
  expeditionGearPiece('vanguard', 'boots', 'Vanguard Sabatons', { armor: 14, magicDefence: 4, health: 6 }),
  expeditionGearPiece('sharpshooter', 'head', 'Sharpshooter Hood', { armor: 12, magicDefence: 3, dodge: 3, accuracy: 2, critChance: 0.04 }),
  expeditionGearPiece('sharpshooter', 'chest', 'Sharpshooter Vest', { armor: 15, magicDefence: 4, dodge: 4, accuracy: 2, critChance: 0.04 }),
  expeditionGearPiece('sharpshooter', 'gloves', 'Sharpshooter Bracers', { armor: 8, magicDefence: 2, dodge: 2, accuracy: 2, critChance: 0.03 }),
  expeditionGearPiece('sharpshooter', 'legs', 'Sharpshooter Leggings', { armor: 14, magicDefence: 3, dodge: 4, accuracy: 2, critChance: 0.04 }),
  expeditionGearPiece('sharpshooter', 'boots', 'Sharpshooter Treads', { armor: 9, magicDefence: 2, dodge: 2, accuracy: 2, critChance: 0.03 }),
  expeditionGearPiece('arcanist', 'head', 'Arcanist Circlet', { armor: 5, magicDefence: 11, dodge: 2, magicPower: 2 }),
  expeditionGearPiece('arcanist', 'chest', 'Arcanist Robes', { armor: 6, magicDefence: 14, dodge: 3, magicPower: 2 }),
  expeditionGearPiece('arcanist', 'gloves', 'Arcanist Wraps', { armor: 4, magicDefence: 8, dodge: 2, magicPower: 1 }),
  expeditionGearPiece('arcanist', 'legs', 'Arcanist Trousers', { armor: 6, magicDefence: 12, dodge: 3, magicPower: 2 }),
  expeditionGearPiece('arcanist', 'boots', 'Arcanist Slippers', { armor: 4, magicDefence: 9, dodge: 2, magicPower: 2 }),
];

// ── Achievement Family Reward Items ──────────────────────────────────────────

// Every fighting style can wear them, so they have no weight class. Their level is about the one of the family.
const achievementFamilyItems = [
  it({ id: 'achievement_vermin_gloves', name: "Ratcatcher's Gloves", itemType: 'armor', slot: 'gloves', tier: 5, requiredLevel: 10, baseStats: { critChance: 0.08, health: 6 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_spiders_boots', name: 'Venomweave Boots', itemType: 'armor', slot: 'boots', tier: 5, requiredLevel: 10, baseStats: { dodge: 2, health: 7 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_boars_chest', name: 'Tuskhide Pauldrons', itemType: 'armor', slot: 'chest', tier: 5, requiredLevel: 10, baseStats: { health: 22 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_wolves_chest', name: 'Wolf Pelt Cloak', itemType: 'armor', slot: 'chest', tier: 5, requiredLevel: 15, baseStats: { dodge: 3, health: 12 }, maxDurability: 200, sellPrice: 0 }),
  { ...weapon('achievement_bandits_weapon', "Bandit Lord's Blade", 5, 'melee', 15, { attack: 17, critChance: 0.05 }), maxDurability: 200, sellPrice: 0 },
  it({ id: 'achievement_treants_shield', name: 'Ironbark Shield', itemType: 'armor', slot: 'off_hand', tier: 5, requiredLevel: 15, baseStats: { armor: 10, health: 10 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_spirits_charm', name: 'Spectral Lantern', itemType: 'armor', slot: 'charm', tier: 5, requiredLevel: 20, baseStats: { ...power(6), magicDefence: 4 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_fae_ring', name: 'Pixie Dust Ring', itemType: 'armor', slot: 'ring', tier: 5, requiredLevel: 20, baseStats: { luck: 6 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_bats_helm', name: 'Echolocation Helm', itemType: 'armor', slot: 'head', tier: 5, requiredLevel: 15, baseStats: { dodge: 3, accuracy: 8 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_goblins_helm', name: "Goblin Hoarder's Crown", itemType: 'armor', slot: 'head', tier: 5, requiredLevel: 15, baseStats: { luck: 7, health: 8 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_golems_charm', name: 'Crystal Core Charm', itemType: 'armor', slot: 'charm', tier: 5, requiredLevel: 20, baseStats: { health: 16, magicDefence: 4 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_crawlers_legs', name: 'Chitin Legguards', itemType: 'armor', slot: 'legs', tier: 5, requiredLevel: 20, baseStats: { armor: 8, health: 12, dodge: 2 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_harpies_boots', name: 'Featherstep Boots', itemType: 'armor', slot: 'boots', tier: 5, requiredLevel: 20, baseStats: { dodge: 3, accuracy: 5, health: 4 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_undead_gloves', name: "Death Knight's Gauntlets", itemType: 'armor', slot: 'gloves', tier: 5, requiredLevel: 25, baseStats: { ...power(6), critDamage: 0.15 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_swampBeasts_belt', name: "Mire Walker's Belt", itemType: 'armor', slot: 'belt', tier: 5, requiredLevel: 25, baseStats: { health: 16, armor: 4 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_witches_helm', name: 'Hexweave Cowl', itemType: 'armor', slot: 'head', tier: 5, requiredLevel: 25, baseStats: { ...power(8), magicDefence: 4, health: 2 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_elementals_neck', name: 'Primordial Shard Necklace', itemType: 'armor', slot: 'neck', tier: 5, requiredLevel: 25, baseStats: { health: 16, magicDefence: 8 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_serpents_ring', name: "Naga Queen's Ring", itemType: 'armor', slot: 'ring', tier: 5, requiredLevel: 30, baseStats: { dodge: 4, health: 6 }, maxDurability: 200, sellPrice: 0 }),
  it({ id: 'achievement_abominations_chest', name: 'Fleshknit Vest', itemType: 'armor', slot: 'chest', tier: 5, requiredLevel: 30, baseStats: { health: 30, dodge: 3 }, maxDurability: 200, sellPrice: 0 }),
];

// ── Export ────────────────────────────────────────────────────────────────────

export function getAllItemTemplates() {
  return [
    ...rawResources,
    ...processedMaterials,
    ...mobDropMaterials,
    ...processedLeather,
    ...consumables,
    ...weapons,
    ...generateArmor(),
    ...offHands,
    ...rawGems,
    ...cutGems,
    ...jewellery,
    ...advancedGear,
    ...backpacks,
    ...bossTrophyMaterials,
    ...bossEquipment,
    ...expeditionGear,
    ...achievementFamilyItems,
  ];
}
