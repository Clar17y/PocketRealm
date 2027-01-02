/** What a craft and an order have in common: the checks before, the payment, the new gear, and all that counts afterwards */

import { prisma, type Prisma } from '@pocketrealm/database';
import {
  CHAT_ACTIVITY_CONSTANTS,
  CRAFTING_CONSTANTS,
  GUILD_CONSTANTS,
  ITEM_RARITY_CONSTANTS,
  PREMIUM_CONSTANTS,
  isRarityAtLeast,
  type CraftDestination,
  type CraftingMaterial,
  type CraftOrderSummary,
  type ItemRarity,
  type ItemStats,
  type RarityCounts,
  type SkillType,
} from '@pocketrealm/shared';
import type { BonusGear, CalculateCraftingCritInput, CraftedPiece } from '@pocketrealm/game-engine';
import { logger } from '../../logger';
import type { AuthPayload } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { assertCanAct, assertNotRecovering, serializeXpGrant, trackAchievements } from '../../utils/routeHelpers.js';
import { createActivityLog } from '../activityLogService';
import { broadcastCraftActivity } from '../chatActivityService';
import { getProfessionLuck } from '../equipmentService';
import { getGameNumbers } from '../gameNumbersService';
import { addGuildXp, getPlayerGuildId } from '../guildService';
import { spendWithTaxTx, taxInfoFromResult, type TaxResult } from '../guildTaxService';
import { getPlayerGuildModifiers } from '../guildUpgradeService';
import { consumeItemsByTemplateTx, getTotalQuantityByTemplate, type ConsumeItemsResult } from '../inventoryService';
import { getHasActivePremiumEntitlement } from '../premiumEntitlement';
import { trackProgress } from '../progressService';
import {
  buildInventoryStateUpdates,
  fetchCharacterProgression,
  fetchInventoryMeta,
  fetchItemDTOs,
  fetchMaterialTotals,
  fetchSkillDTOs,
} from '../stateUpdateHelpers';
import type { StatsIncrements } from '../statsService';
import type { SpendTurnsResult } from '../turnBankService';
import type { EventModifierBadge } from '../worldEventService';
import type { GrantXpResult } from '../xpService';
import {
  assertZoneAllowsCrafting,
  assertZoneAllowsRecipeLevel,
  getLuckOfCritBonus,
  getSkillLevel,
  getZoneCraftingLevel,
  isItemType,
  isSkillType,
  parseMaterials,
} from './helpers';

/** A backpack that is too heavy does not matter for what goes to the stash. */
export async function assertCanCraftInto(destination: CraftDestination, playerId: string): Promise<void> {
  await (destination === 'inventory' ? assertCanAct(playerId) : assertNotRecovering(playerId));
}

export interface CraftJob {
  recipe: Prisma.CraftingRecipeGetPayload<{ include: { resultTemplate: true } }>;
  skillType: SkillType;
  skillLevel: number;
  materials: CraftingMaterial[];
  zoneId: string;
}

/** The recipe and what it takes, if the player can use it where they are. */
export async function openRecipe(playerId: string, recipeId: string): Promise<CraftJob> {
  const zone = await getZoneCraftingLevel(playerId);
  assertZoneAllowsCrafting(zone);

  const recipe = await prisma.craftingRecipe.findUnique({
    where: { id: recipeId },
    include: { resultTemplate: true },
  });
  if (!recipe) {
    throw new AppError(404, 'Recipe not found', 'NOT_FOUND');
  }

  const { skillType } = recipe;
  if (!isSkillType(skillType)) {
    throw new AppError(400, 'Recipe has invalid skillType', 'INVALID_RECIPE');
  }

  const skillLevel = await getSkillLevel(playerId, skillType);
  if (skillLevel < recipe.requiredLevel) {
    throw new AppError(400, 'Insufficient crafting level', 'INSUFFICIENT_LEVEL');
  }
  assertZoneAllowsRecipeLevel(zone, recipe.requiredLevel);
  if (recipe.isAdvanced) {
    const unlocked = await prisma.playerRecipe.findUnique({
      where: { playerId_recipeId: { playerId, recipeId: recipe.id } },
      select: { recipeId: true },
    });
    if (!unlocked) {
      throw new AppError(403, 'Advanced recipe is not unlocked yet', 'RECIPE_NOT_UNLOCKED');
    }
  }

  return { recipe, skillType, skillLevel, materials: parseMaterials(recipe.materials), zoneId: zone.zoneId };
}

/** How often the player can craft with the materials in the backpack and the stash. */
export async function getCraftsInStock(playerId: string, { materials }: CraftJob): Promise<number> {
  const crafts = await Promise.all(materials.map(async ({ templateId, quantity }) =>
    Math.floor(await getTotalQuantityByTemplate(playerId, templateId) / quantity)));
  return Math.min(...crafts);
}

/** What the rarity of a craft depends on. `critBonus` is that of a scroll. */
export async function getCraftOdds(playerId: string, { recipe, skillLevel }: CraftJob, critBonus = 0): Promise<CalculateCraftingCritInput> {
  const { itemType } = recipe.resultTemplate;
  const luck = await getProfessionLuck(playerId, await getGameNumbers());
  const guildMods = await getPlayerGuildModifiers(playerId);
  const hasChampion = await getHasActivePremiumEntitlement(prisma, playerId);
  return {
    skillLevel,
    requiredLevel: recipe.requiredLevel,
    luckStat: luck + getLuckOfCritBonus(guildMods.craftingCrit + critBonus),
    itemType: isItemType(itemType) ? itemType : 'resource',
    championMultiplier: hasChampion ? PREMIUM_CONSTANTS.BONUS_MULTIPLIER : 1,
  };
}

export function getBonusGear({ recipe }: CraftJob): BonusGear {
  return { ...recipe.resultTemplate, baseStats: recipe.resultTemplate.baseStats as ItemStats | null };
}

/** How long new gear lasts: longer if the player is far above the recipe. Null for what does not wear. */
export function getCraftedDurability({ recipe, skillLevel }: CraftJob) {
  const { itemType, maxDurability: baseMax } = recipe.resultTemplate;
  if (itemType !== 'weapon' && itemType !== 'armor') return null;
  const levelBuckets = Math.floor((skillLevel - recipe.requiredLevel) / 10);
  const durabilityBonusPct = levelBuckets * CRAFTING_CONSTANTS.DURABILITY_BONUS_PER_10_LEVELS;
  return { baseMax, durabilityBonusPct, craftedMax: Math.floor(baseMax * (1 + durabilityBonusPct / 100)) };
}

interface CraftPayment extends ConsumeItemsResult {
  turnSpend: SpendTurnsResult;
  taxResult: TaxResult;
}

/** Takes the turns and the materials. The player is held afterwards. */
export async function payForCraftsTx(
  tx: Prisma.TransactionClient,
  playerId: string,
  { materials }: CraftJob,
  crafts: number,
  turns: number,
): Promise<CraftPayment> {
  const payment: CraftPayment = {
    ...await spendWithTaxTx(tx, playerId, turns),
    fullyConsumedIds: [],
    partiallyConsumedIds: [],
  };
  for (const { templateId, quantity } of materials) {
    const consumed = await consumeItemsByTemplateTx(tx, playerId, templateId, quantity * crafts);
    payment.fullyConsumedIds.push(...consumed.fullyConsumedIds);
    payment.partiallyConsumedIds.push(...consumed.partiallyConsumedIds);
  }
  return payment;
}

export interface CraftedItemDetail {
  id: string;
  isCrit: boolean;
  rarity: ItemRarity;
  bonusStats?: ItemStats;
}

export async function createGearTx(
  tx: Prisma.TransactionClient,
  playerId: string,
  job: CraftJob,
  pieces: CraftedPiece[],
  destination: CraftDestination,
): Promise<CraftedItemDetail[]> {
  const durability = getCraftedDurability(job)?.craftedMax ?? null;
  const details: CraftedItemDetail[] = [];
  for (const { rarity, bonusStats } of pieces) {
    const { id } = await tx.item.create({
      data: {
        ownerId: playerId,
        templateId: job.recipe.resultTemplateId,
        rarity,
        quantity: 1,
        maxDurability: durability,
        currentDurability: durability,
        bonusStats: bonusStats ? (bonusStats as Prisma.InputJsonObject) : undefined,
        inStash: destination === 'stash',
      },
      select: { id: true },
    });
    details.push(bonusStats ? { id, isCrit: true, rarity, bonusStats } : { id, isCrit: false, rarity });
  }
  return details;
}

interface FinishedCraft {
  player: AuthPayload;
  job: CraftJob;
  crafts: number;
  /** What counts as crafted for quests and achievements */
  rarities: RarityCounts;
  payment: CraftPayment;
  xpGrant: GrantXpResult;
  destination: CraftDestination;
  newItemIds: string[];
  updatedItemIds: string[];
  craftedItemDetails: CraftedItemDetail[];
  activeEvents: EventModifierBadge[];
  /** How often an order went to the forge, and what it says about itself */
  forgings?: number;
  order?: CraftOrderSummary;
}

/** Guild, quests, achievements, log and chat. Returns the answer for the website. */
export async function finishCraft({
  player,
  job,
  crafts,
  rarities,
  payment,
  xpGrant,
  destination,
  newItemIds,
  updatedItemIds,
  craftedItemDetails,
  activeEvents,
  forgings = 0,
  order,
}: FinishedCraft) {
  const { playerId } = player;
  const { recipe, skillType, materials, zoneId } = job;
  const { turnSpend, taxResult, fullyConsumedIds, partiallyConsumedIds } = payment;
  const craftedItemIds = [...newItemIds, ...updatedItemIds];
  const { rare = 0, epic = 0, legendary = 0 } = rarities;

  logger.info({
    playerId,
    recipeId: recipe.id,
    rarity: craftedItemDetails[0]?.rarity ?? 'common',
  }, 'Item crafted');

  // --- Guild XP & contract/quest progress ---
  const guildId = await getPlayerGuildId(playerId);
  if (guildId) {
    await addGuildXp(guildId, GUILD_CONSTANTS.XP_PER_CRAFT * crafts);
  }
  const questProgress = [
    ...await trackProgress(playerId, 'craft_items', crafts),
    ...await trackProgress(playerId, 'craft_rare', rare + epic + legendary),
  ];

  // --- Achievement tracking (counters + derived checks) ---
  const made: StatsIncrements = {};
  if (recipe.resultTemplate.itemType !== 'resource') {
    made.totalCrafts = crafts;
    if (rare) made.totalRaresCrafted = rare;
    if (epic) made.totalEpicsCrafted = epic;
    if (legendary) made.totalLegendariesCrafted = legendary;
  }
  if (forgings) made.totalForgeUpgrades = forgings;
  const statKeys = Object.keys(made);
  if (xpGrant.newLevel) statKeys.push('highestSkillLevel');
  if (xpGrant.characterLevelAfter && xpGrant.characterLevelAfter > (xpGrant.characterLevelBefore ?? 0)) statKeys.push('highestCharacterLevel');
  await trackAchievements(playerId, { ...made, totalTurnsSpent: turnSpend.spent }, { statKeys });

  const log = await createActivityLog({
    playerId,
    activityType: 'crafting',
    turnsSpent: turnSpend.spent,
    result: {
      recipeId: recipe.id,
      skillType,
      requiredLevel: recipe.requiredLevel,
      quantity: crafts,
      turnCost: recipe.turnCost,
      materials,
      resultTemplateId: recipe.resultTemplateId,
      craftedItemIds,
      craftedItemDetails,
      durability: getCraftedDurability(job),
      xp: serializeXpGrant(xpGrant),
      destination,
      ...(order && { order }),
    },
  });

  const bestCraft = craftedItemDetails
    .filter((item) => isRarityAtLeast(item.rarity, CHAT_ACTIVITY_CONSTANTS.MIN_CRAFT_RARITY))
    .sort(
      (a, b) => ITEM_RARITY_CONSTANTS.ORDER.indexOf(b.rarity) - ITEM_RARITY_CONSTANTS.ORDER.indexOf(a.rarity),
    )[0];

  if (bestCraft) {
    void broadcastCraftActivity({
      zoneId,
      actorPlayerId: playerId,
      actorUsername: player.username,
      itemName: recipe.resultTemplate.name,
      rarity: bestCraft.rarity,
      skillType,
    }).catch((error: unknown) => {
      logger.error({ err: error, playerId, recipeId: recipe.id }, 'Craft activity broadcast failed');
    });
  }

  // The website keeps only the backpack, so it does not hear of new items in the stash
  const inBackpack = (ids: string[]) => (destination === 'inventory' ? ids : []);
  const [added, updated, skills, characterProgression, inventoryMeta, materialTotals] = await Promise.all([
    fetchItemDTOs(inBackpack(newItemIds)),
    fetchItemDTOs([...partiallyConsumedIds, ...inBackpack(updatedItemIds)]),
    fetchSkillDTOs(playerId),
    fetchCharacterProgression(playerId),
    fetchInventoryMeta(playerId),
    fetchMaterialTotals(playerId),
  ]);

  return {
    logId: log.id,
    turns: turnSpend,
    crafted: {
      recipeId: recipe.id,
      resultTemplateId: recipe.resultTemplateId,
      quantity: crafts,
      craftedItemIds,
    },
    craftedItemDetails,
    xp: serializeXpGrant(xpGrant),
    tax: taxInfoFromResult(taxResult),
    ...(order && { order }),
    ...(questProgress.length > 0 ? { questProgress } : {}),
    ...(activeEvents.length > 0 ? { activeEvents } : {}),
    stateUpdates: {
      ...buildInventoryStateUpdates({
        removed: fullyConsumedIds,
        added,
        updated,
        inventoryUsedSlots: inventoryMeta.inventoryUsedSlots,
        materialTotals,
      }),
      skills,
      characterProgression,
    },
  };
}
