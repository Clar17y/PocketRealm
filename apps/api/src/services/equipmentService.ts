import { Prisma, prisma } from '@pocketrealm/database';
import type { EquipmentSlot, GameNumbers, ItemStats, SkillType, WornGear } from '@pocketrealm/shared';
import { ALL_EQUIPMENT_SLOTS, ALL_SKILLS, getJewellerySetStats, getRequiredAttribute } from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { getPlayerProgressionState, normalizePlayerAttributes } from './attributesService';
import { cachedQuery, invalidateCache } from './cacheService';
import { getGameNumbers } from './gameNumbersService';

const equipmentCacheKey = (playerId: string) => `equipment:stats:${playerId}`;

/** Invalidate the equipment stats cache for a player. Call after transactions commit. */
export async function invalidateEquipmentCache(playerId: string): Promise<void> {
  await invalidateCache(equipmentCacheKey(playerId));
}

export interface EquipmentStats {
  attack: number;
  rangedPower: number;
  magicPower: number;
  accuracy: number;
  armor: number;
  magicDefence: number;
  health: number;
  dodge: number;
  luck: number;
  critChance: number;
  critDamage: number;
  inventorySlots: number;
}

export function isSkillType(value: string): value is SkillType {
  return ALL_SKILLS.includes(value as SkillType);
}

export async function ensureEquipmentSlots(
  playerId: string,
  tx?: Prisma.TransactionClient,
): Promise<void> {
  const db = tx ?? prisma;
  const existing = await db.playerEquipment.findMany({
    where: { playerId },
    select: { slot: true },
  });

  const existingSlots = new Set(existing.map((e: typeof existing[number]) => e.slot));
  const missing = ALL_EQUIPMENT_SLOTS.filter((slot) => !existingSlots.has(slot));
  if (missing.length === 0) return;

  await db.playerEquipment.createMany({
    data: missing.map((slot) => ({ playerId, slot, itemId: null })),
  });
}

/** Fetch the item currently in an equipment slot (with template), or null if empty. */
export async function getEquippedItemInSlot(playerId: string, slot: EquipmentSlot) {
  await ensureEquipmentSlots(playerId);
  const row = await prisma.playerEquipment.findUnique({
    where: { playerId_slot: { playerId, slot } },
    include: { item: { include: { template: true } } },
  });
  return row?.item ?? null;
}

/** What a player wears, so that the website can draw it. */
export async function getWornGear(playerId: string): Promise<WornGear> {
  const equipped = await prisma.playerEquipment.findMany({
    where: { playerId, itemId: { not: null } },
    select: { slot: true, item: { select: { template: { select: { name: true } } } } },
  });
  return Object.fromEntries(equipped.map(({ slot, item }) => [slot, item?.template.name]));
}

/** Broken gear gives nothing. */
function isBroken(item: { currentDurability: number | null; template: { maxDurability: number } } | null): boolean {
  return (item?.currentDurability ?? item?.template?.maxDurability ?? 1) <= 0;
}

/** The raid set of each worn piece that is not broken, or null for a piece without a set. */
export async function getWornSetIds(playerId: string): Promise<(string | null)[]> {
  const equipped = await prisma.playerEquipment.findMany({
    where: { playerId, itemId: { not: null } },
    select: {
      item: { select: { currentDurability: true, template: { select: { setId: true, maxDurability: true } } } },
    },
  });
  return equipped.flatMap(({ item }) => (item && !isBroken(item) ? [item.template.setId] : []));
}

interface WornStats extends EquipmentStats {
  /** The names of all worn pieces that are not broken. Earlier versions of the server left them out of the cache. */
  pieces?: string[];
}

/** What the gear of a player adds, with the bonus of a jewellery set. */
export async function getEquipmentStats(playerId: string): Promise<EquipmentStats> {
  const [{ pieces = [], ...stats }, numbers] = await Promise.all([
    cachedQuery(equipmentCacheKey(playerId), () => sumWornGear(playerId), 600),
    getGameNumbers(),
  ]);

  const setStats = getJewellerySetStats(pieces, numbers);
  for (const stat of Object.keys(setStats) as (keyof ItemStats)[]) stats[stat] += setStats[stat] ?? 0;
  return stats;
}

async function sumWornGear(playerId: string): Promise<WornStats> {
  const equipped = await prisma.playerEquipment.findMany({
    where: { playerId, itemId: { not: null } },
    select: {
      slot: true,
      item: {
        select: {
          currentDurability: true,
          bonusStats: true,
          template: {
            select: {
              name: true,
              baseStats: true,
              maxDurability: true,
            },
          },
        },
      },
    },
  });

  const pieces: string[] = [];
  let attack = 0;
  let rangedPower = 0;
  let magicPower = 0;
  let accuracy = 0;
  let armor = 0;
  let magicDefence = 0;
  let health = 0;
  let dodge = 0;
  let luck = 0;
  let critChance = 0;
  let critDamage = 0;
  let inventorySlots = 0;

  for (const { item } of equipped) {
    if (!item || isBroken(item)) continue;

    pieces.push(item.template.name);
    const baseStats = item.template.baseStats as Record<string, unknown> | null;
    const bonusStats = item.bonusStats as Record<string, unknown> | null;
    const statSources = [baseStats, bonusStats];

    for (const stats of statSources) {
      if (!stats) continue;
      if (typeof stats.attack === 'number') attack += stats.attack;
      if (typeof stats.rangedPower === 'number') rangedPower += stats.rangedPower;
      if (typeof stats.magicPower === 'number') magicPower += stats.magicPower;
      if (typeof stats.accuracy === 'number') accuracy += stats.accuracy;
      if (typeof stats.armor === 'number') armor += stats.armor;
      if (typeof stats.magicDefence === 'number') magicDefence += stats.magicDefence;
      if (typeof stats.health === 'number') health += stats.health;
      if (typeof stats.dodge === 'number') dodge += stats.dodge;
      if (typeof stats.luck === 'number') luck += stats.luck;
      if (typeof stats.critChance === 'number') critChance += stats.critChance;
      if (typeof stats.critDamage === 'number') critDamage += stats.critDamage;
      if (typeof stats.inventorySlots === 'number') inventorySlots += stats.inventorySlots;
    }
  }

  return { pieces, attack, rangedPower, magicPower, accuracy, armor, magicDefence, health, dodge, luck, critChance, critDamage, inventorySlots };
}

async function getLuck(playerId: string): Promise<{ gear: number; attribute: number }> {
  const [equipmentStats, progression] = await Promise.all([
    getEquipmentStats(playerId),
    getPlayerProgressionState(playerId),
  ]);
  return { gear: equipmentStats.luck, attribute: progression.attributes.luck };
}

/** The Luck that counts in crafting and gathering. */
export async function getProfessionLuck(playerId: string, numbers: GameNumbers): Promise<number> {
  const { gear, attribute } = await getLuck(playerId);
  return gear + attribute * numbers['CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK'];
}

/** The Luck that counts in the forge. */
export async function getForgeLuck(playerId: string): Promise<number> {
  const { gear, attribute } = await getLuck(playerId);
  return gear + attribute;
}

export async function equipItem(
  playerId: string,
  itemId: string,
  slot: EquipmentSlot
): Promise<void> {
  const numbers = await getGameNumbers();
  await ensureEquipmentSlots(playerId);

  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: { template: true },
  });

  if (!item || item.ownerId !== playerId) {
    throw new AppError(404, 'Item not found', 'NOT_FOUND');
  }

  if (item.template.itemType !== 'weapon' && item.template.itemType !== 'armor') {
    throw new AppError(400, 'Only weapons/armor can be equipped', 'INVALID_ITEM_TYPE');
  }

  if (!item.template.slot) {
    throw new AppError(400, 'Item is not equipable', 'NOT_EQUIPABLE');
  }

  if (item.template.slot !== slot) {
    throw new AppError(400, `Item must be equipped in slot ${item.template.slot}`, 'INVALID_SLOT');
  }

  if (item.quantity !== 1) {
    throw new AppError(400, 'Cannot equip stacked items', 'INVALID_STACK');
  }

  // Armor is gated by character level.
  if (item.template.itemType === 'armor') {
    const player = await prisma.player.findUnique({
      where: { id: playerId },
      select: { characterLevel: true },
    });
    if (!player) {
      throw new AppError(404, 'Player not found', 'NOT_FOUND');
    }
    if (player.characterLevel < item.template.requiredLevel) {
      throw new AppError(400, `Insufficient character level to equip ${item.template.slot ?? 'armor'} (requires level ${item.template.requiredLevel})`, 'INSUFFICIENT_LEVEL');
    }
  } else if (item.template.requiredSkill) {
    // Weapons still use skill-based requirements.
    if (!isSkillType(item.template.requiredSkill)) {
      throw new AppError(400, 'Item template has invalid requiredSkill', 'INVALID_TEMPLATE');
    }

    const skill = await prisma.playerSkill.findUnique({
      where: {
        playerId_skillType: { playerId, skillType: item.template.requiredSkill },
      },
      select: { level: true },
    });

    const level = skill?.level ?? 1;
    if (level < item.template.requiredLevel) {
      throw new AppError(400, 'Insufficient skill level to equip item', 'INSUFFICIENT_LEVEL');
    }
  }

  const required = getRequiredAttribute(item.template, numbers);
  await prisma.$transaction(async (tx) => {
    // The lock also keeps an Attribute Reset Scroll from taking the points back before the piece is on.
    const [player] = await tx.$queryRaw<{ attributes: unknown }[]>`SELECT attributes FROM "players" WHERE id = ${playerId} FOR NO KEY UPDATE`;
    if (required && normalizePlayerAttributes(player?.attributes)[required.attribute] < required.points) {
      throw new AppError(400, `Insufficient ${required.attribute} to equip item (requires ${required.points})`, 'INSUFFICIENT_ATTRIBUTE');
    }
    // It can have been sold or salvaged since it was read above
    if (await tx.item.count({ where: { id: itemId, ownerId: playerId } }) === 0) {
      throw new AppError(404, 'Item not found', 'NOT_FOUND');
    }

    // Ensure the item isn't equipped in another slot (same player)
    await tx.playerEquipment.updateMany({
      where: { playerId, itemId },
      data: { itemId: null },
    });

    await tx.playerEquipment.upsert({
      where: { playerId_slot: { playerId, slot } },
      create: { playerId, slot, itemId },
      update: { itemId },
    });
  });

  await invalidateCache(equipmentCacheKey(playerId));
}

/** Takes off everything that asks for attribute points, for a player who has none left. Call `invalidateEquipmentCache` after the commit. */
export async function unequipGearWithAttributes(playerId: string, numbers: GameNumbers, tx: Prisma.TransactionClient): Promise<void> {
  const worn = await tx.playerEquipment.findMany({
    where: { playerId, itemId: { not: null } },
    select: { slot: true, item: { select: { template: true } } },
  });
  const slots = worn.filter(({ item }) => item && getRequiredAttribute(item.template, numbers)).map(({ slot }) => slot);
  if (slots.length === 0) return;

  await tx.playerEquipment.updateMany({
    where: { playerId, slot: { in: slots } },
    data: { itemId: null },
  });
}

export async function unequipSlot(playerId: string, slot: EquipmentSlot): Promise<void> {
  await ensureEquipmentSlots(playerId);

  await prisma.playerEquipment.update({
    where: { playerId_slot: { playerId, slot } },
    data: { itemId: null },
  });

  await invalidateCache(equipmentCacheKey(playerId));
}

