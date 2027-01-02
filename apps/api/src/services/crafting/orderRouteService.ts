import { prisma } from '@pocketrealm/database';
import { ITEM_RARITY_CONSTANTS, type CraftOrderRarity } from '@pocketrealm/shared';
import { getCraftOrderSlots, getPossibleBonuses, runCraftOrder, type CraftOrderResult } from '@pocketrealm/game-engine';
import { AppError } from '../../middleware/errorHandler';
import { routeJson, type AuthenticatedRouteServiceRequest, type RouteServiceResponse } from '../../utils/routeServiceResponse';
import { getForgeLuck } from '../equipmentService';
import { checkActivityLockout } from '../expeditionLockoutService';
import { getTurnsBeforeTax } from '../guildTaxService';
import { getInventoryState } from '../inventoryService';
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
import { craftOrderSchema } from './helpers';

/** What crafting alone brought counts as crafted, and so do the ordered pieces that came from the forge. */
function countRarities({ crafted, worked }: CraftOrderResult, ordered: CraftOrderRarity) {
  const { ORDER } = ITEM_RARITY_CONSTANTS;
  const lastStep = ORDER[ORDER.indexOf(ordered) - 1]!;
  return { ...crafted, [ordered]: (crafted[ordered] ?? 0) + (worked[lastStep] ?? 0) };
}

/** Crafts and forges until the ordered pieces are done. The pieces that the player already has stay untouched, and no scroll is used. */
export async function orderCraft(input: AuthenticatedRouteServiceRequest): Promise<RouteServiceResponse> {
  const { playerId } = input.player;
  const { recipeId, rarity, pieces, maxCrafts, destination } = craftOrderSchema.parse(input.body);

  await checkActivityLockout(playerId);
  await assertCanCraftInto(destination, playerId);

  const job = await openRecipe(playerId, recipeId);
  const { recipe, skillType } = job;
  const gear = getBonusGear(job);
  if (recipe.resultTemplate.stackable || getPossibleBonuses(gear).length === 0) {
    throw new AppError(400, 'Only weapons and armor can be ordered', 'NOT_ORDERABLE');
  }

  const craftsInStock = await getCraftsInStock(playerId, job);
  if (craftsInStock < 1) {
    throw new AppError(400, 'Insufficient materials', 'INSUFFICIENT_ITEMS');
  }
  if (destination === 'inventory') {
    const slots = getCraftOrderSlots(rarity, pieces);
    const { availableSlots } = await getInventoryState(playerId);
    if (availableSlots < slots) {
      throw new AppError(400, `This order needs ${slots} free backpack slots.`, 'BACKPACK_FULL');
    }
  }

  const result = runCraftOrder({
    rarity,
    pieces,
    maxCrafts,
    craftsInStock,
    gear,
    craft: await getCraftOdds(playerId, job),
    forgeLuck: await getForgeLuck(playerId),
    craftTurns: recipe.turnCost,
    maxTurns: await getTurnsBeforeTax(playerId),
  });
  if (result.crafts === 0) {
    throw new AppError(400, 'Insufficient turns', 'INSUFFICIENT_TURNS');
  }

  const { payment, craftedItemDetails } = await prisma.$transaction(async (tx) => {
    const payment = await payForCraftsTx(tx, playerId, job, result.crafts, result.turns);
    return { payment, craftedItemDetails: await createGearTx(tx, playerId, job, result.pieces, destination) };
  });

  const { crafts, finished, end, crafted, forged, worked } = result;
  return routeJson(await finishCraft({
    player: input.player,
    job,
    crafts,
    rarities: countRarities(result, rarity),
    payment,
    xpGrant: await grantSkillXp(playerId, skillType, recipe.xpReward, undefined, undefined, crafts),
    destination,
    newItemIds: craftedItemDetails.map(({ id }) => id),
    updatedItemIds: [],
    craftedItemDetails,
    activeEvents: [],
    forgings: Object.values(forged).reduce((sum, count) => sum + count, 0),
    order: { rarity, pieces, finished, end, crafted, forged, worked },
  }));
}
