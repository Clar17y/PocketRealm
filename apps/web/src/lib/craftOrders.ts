import { getCraftOrderChance, getCraftsForChance } from '@pocketrealm/game-engine';
import { ITEM_RARITY_CONSTANTS, type CraftOrderSummary, type ItemRarity } from '@pocketrealm/shared';
import type { CraftOrderResponse } from './api';
import { formatStats } from './statFormat';

/** The chances that an order can be limited to, besides everything that the player can pay for */
const CHANCES = [0.5, 0.75, 0.9];

export interface OrderLimit {
  crafts: number;
  /** That all pieces are done by then */
  chance: number;
}

/** How far an order may go, from cautious to `most`. None if the player can't pay for a single craft. */
export function getOrderLimits(craftsPerPiece: number, pieces: number, most: number): OrderLimit[] {
  if (most < 1) return [];
  const limits = CHANCES.map((chance) => getCraftsForChance(craftsPerPiece, pieces, chance, most));
  return [...new Set([...limits, most])].map((crafts) => ({
    crafts,
    chance: getCraftOrderChance(craftsPerPiece, pieces, crafts),
  }));
}

/** Never 0% or 100%, because no order is hopeless or certain. */
export function formatChance(chance: number): string {
  if (chance < 0.01) return '<1%';
  if (chance > 0.99) return '>99%';
  return `${Math.round(chance * 100)}%`;
}

export function countForgings({ forged }: CraftOrderSummary): number {
  return Object.values(forged).reduce((sum, count) => sum + count, 0);
}

/** From legendary down, for lists of pieces */
export const RARITIES_FROM_TOP: readonly ItemRarity[] = [...ITEM_RARITY_CONSTANTS.ORDER].reverse();

export function countPieces(pieces: CraftOrderResponse['craftedItemDetails'], rarity: ItemRarity): number {
  return pieces.filter((piece) => piece.rarity === rarity).length;
}

/** What an order did, for the activity log */
export function describeOrder({ order, crafted, craftedItemDetails }: CraftOrderResponse, itemName: string): string[] {
  const leftOver = craftedItemDetails.slice(order.finished);
  const rest = RARITIES_FROM_TOP
    .filter((rarity) => countPieces(leftOver, rarity) > 0)
    .map((rarity) => `${countPieces(leftOver, rarity)} ${rarity}`);
  return [
    `Order of ${order.rarity} ${itemName}: ${order.finished} of ${order.pieces} done after ${crafted.quantity} crafts and ${countForgings(order)} forgings.`,
    ...craftedItemDetails.slice(0, order.finished).map(({ rarity, bonusStats }) => `New ${rarity} ${itemName}: ${formatStats(bonusStats)}.`),
    ...(rest.length > 0 ? [`Left over: ${rest.join(', ')}.`] : []),
  ];
}
