import { prisma } from '@pocketrealm/database';
import { STARTER_LOADOUT } from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { getOwnedItem } from '../utils/routeHelpers';
import { lockPlayers } from '../utils/rowLocks';

/** Destroys an item or this many of its stack. Returns how many are left. */
export async function destroyItem(playerId: string, itemId: string, amount?: number): Promise<number> {
  return prisma.$transaction(async (tx) => {
    // A round of an expedition can drink from the same stack at this moment
    await lockPlayers(tx, playerId);
    const item = await getOwnedItem(playerId, itemId, { requireNotEquipped: true }, tx);

    if (item.template.stackable && amount && amount < item.quantity) {
      const { quantity } = await tx.item.update({
        where: { id: item.id },
        data: { quantity: { decrement: amount } },
      });
      return quantity;
    }

    await tx.item.delete({ where: { id: item.id } });
    return 0;
  });
}

/** Gives a player one of the starter weapons, only once. Returns the id of the new item. */
export async function claimStarterWeapon(
  playerId: string,
  weaponType: keyof typeof STARTER_LOADOUT.starterWeaponIds,
): Promise<string> {
  const templateId = STARTER_LOADOUT.starterWeaponIds[weaponType];

  return prisma.$transaction(async (tx) => {
    await lockPlayers(tx, playerId);

    // Check if player already claimed a starter weapon (any of the 3 types)
    const existingClaim = await tx.item.findFirst({
      where: { ownerId: playerId, templateId: { in: Object.values(STARTER_LOADOUT.starterWeaponIds) } },
      select: { id: true },
    });

    if (existingClaim) {
      throw new AppError(400, 'Starter weapon already claimed', 'ALREADY_CLAIMED');
    }

    const template = await tx.itemTemplate.findUnique({
      where: { id: templateId },
      select: { maxDurability: true },
    });

    if (!template) {
      throw new AppError(500, 'Starter weapon template missing', 'MISSING_TEMPLATE');
    }

    const item = await tx.item.create({
      data: {
        ownerId: playerId,
        templateId,
        rarity: 'common',
        quantity: 1,
        maxDurability: template.maxDurability,
        currentDurability: template.maxDurability,
      },
      select: { id: true },
    });
    return item.id;
  });
}
