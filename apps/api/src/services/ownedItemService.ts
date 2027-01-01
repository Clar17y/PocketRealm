import { prisma } from '@pocketrealm/database';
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
