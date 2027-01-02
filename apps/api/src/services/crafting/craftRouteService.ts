import { prisma } from '@pocketrealm/database';
import { CRAFTING_CONSTANTS, type RarityCounts } from '@pocketrealm/shared';
import { calculateCraftingCrit, rollBonusStatsForRarity, type CraftedPiece } from '@pocketrealm/game-engine';
import { AppError } from '../../middleware/errorHandler';
import { routeJson, type AuthenticatedRouteServiceRequest, type RouteServiceResponse } from '../../utils/routeServiceResponse';
import { consumeBuffStandalone, getBuffValue } from '../buffService';
import { checkActivityLockout } from '../expeditionLockoutService';
import { addStackableItemTx, getInventoryState } from '../inventoryService';
import { grantSkillXp } from '../xpService';
import {
  assertCanCraftInto,
  createGearTx,
  finishCraft,
  getBonusGear,
  getCraftOdds,
  getCraftsInStock,
  openRecipe,
  payForCraftsTx,
} from './craftSteps';
import { craftSchema } from './helpers';

export async function craftItem(input: AuthenticatedRouteServiceRequest): Promise<RouteServiceResponse> {
  const { playerId } = input.player;
  const { recipeId, quantity, destination } = craftSchema.parse(input.body);

  await checkActivityLockout(playerId);
  await assertCanCraftInto(destination, playerId);

  const job = await openRecipe(playerId, recipeId);
  const { recipe, skillType } = job;
  const { stackable } = recipe.resultTemplate;

  if (await getCraftsInStock(playerId, job) < quantity) {
    throw new AppError(400, 'Insufficient materials', 'INSUFFICIENT_ITEMS');
  }

  // Check the space before spending turns
  const slots = stackable ? 1 : quantity;
  if (destination === 'inventory') {
    const existingStack = stackable && await prisma.item.findFirst({
      where: { ownerId: playerId, templateId: recipe.resultTemplateId, inStash: false },
    });
    if (!existingStack && (await getInventoryState(playerId)).availableSlots < slots) {
      throw new AppError(400, 'Backpack is full. Make space before crafting.', 'BACKPACK_FULL');
    }
  } else if (slots > CRAFTING_CONSTANTS.STASH_MAX_PIECES) {
    throw new AppError(400, `One craft can put ${CRAFTING_CONSTANTS.STASH_MAX_PIECES} pieces into the stash at most.`, 'TOO_MANY_PIECES');
  }

  // Fetch shop crafting crit buff before transaction (read-only)
  const shopCraftingCrit = await getBuffValue(playerId, 'crafting_crit');

  // Roll gear outside the transaction (pure RNG, no DB)
  const odds = stackable ? null : await getCraftOdds(playerId, job, shopCraftingCrit);
  const gear = getBonusGear(job);
  const pieces = odds && Array.from({ length: quantity }, (): CraftedPiece => {
    const { rarity } = calculateCraftingCrit(odds);
    return { rarity, bonusStats: rollBonusStatsForRarity(gear, rarity) };
  });

  // Single transaction: spend turns + consume materials + create items
  const { payment, newItemIds, updatedItemIds, craftedItemDetails } = await prisma.$transaction(async (tx) => {
    const payment = await payForCraftsTx(tx, playerId, job, quantity, recipe.turnCost * quantity);
    if (pieces) {
      const craftedItemDetails = await createGearTx(tx, playerId, job, pieces, destination);
      return { payment, newItemIds: craftedItemDetails.map(({ id }) => id), updatedItemIds: [], craftedItemDetails };
    }
    const { itemId, created } = await addStackableItemTx(tx, playerId, recipe.resultTemplateId, quantity, destination === 'stash');
    return { payment, newItemIds: created ? [itemId] : [], updatedItemIds: created ? [] : [itemId], craftedItemDetails: [] };
  });

  // Consume shop crafting crit buff (one use per craft action)
  if (shopCraftingCrit > 0) await consumeBuffStandalone(playerId, 'crafting_crit');

  const rarities: RarityCounts = {};
  for (const { rarity } of craftedItemDetails) rarities[rarity] = (rarities[rarity] ?? 0) + 1;

  return routeJson(await finishCraft({
    player: input.player,
    job,
    crafts: quantity,
    rarities,
    payment,
    xpGrant: await grantSkillXp(playerId, skillType, recipe.xpReward * quantity),
    destination,
    newItemIds,
    updatedItemIds,
    craftedItemDetails,
    activeEvents: shopCraftingCrit > 0
      ? [{ title: 'Crafting Crit Scroll', effectType: 'crafting_crit_up', effectValue: shopCraftingCrit, isGlobal: false }]
      : [],
  }));
}
