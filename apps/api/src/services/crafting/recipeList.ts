import { prisma } from '@pocketrealm/database';
import { CRAFTING_CONSTANTS, type CraftingMaterial, type CraftOrderOffer } from '@pocketrealm/shared';
import { getPlayerGuildModifiers } from '../guildUpgradeService';
import { getCachedCraftingRecipes } from '../staticDataCacheService';
import { buildRecipeDiscoveryHint, getLuckOfCritBonus, parseMaterials } from './helpers';

export interface MaterialTemplateSummary {
  id: string;
  name: string;
  itemType: string;
  stackable: boolean;
}

async function getCraftOrderOffer(playerId: string): Promise<CraftOrderOffer> {
  const { craftingCrit } = await getPlayerGuildModifiers(playerId);
  return {
    maxCrafts: CRAFTING_CONSTANTS.ORDER_MAX_CRAFTS,
    maxPieces: CRAFTING_CONSTANTS.ORDER_MAX_PIECES,
    guildLuck: getLuckOfCritBonus(craftingCrit),
  };
}

/** All recipes as the player sees them, what the zone can craft, and what can be ordered. */
export async function listRecipes(playerId: string, currentZoneId: string | null) {
  const [learnedAdvancedRecipes, currentZone, recipes, craftOrders] = await Promise.all([
    prisma.playerRecipe.findMany({
      where: { playerId },
      select: { recipeId: true },
    }) as Promise<Array<{ recipeId: string }>>,
    currentZoneId
      ? prisma.zone.findUnique({
          where: { id: currentZoneId },
          select: { name: true, maxCraftingLevel: true },
        })
      : Promise.resolve(null),
    getCachedCraftingRecipes(),
    getCraftOrderOffer(playerId),
  ]);
  const learnedRecipeIds = new Set(learnedAdvancedRecipes.map((entry) => entry.recipeId));

  const visible = recipes.map((recipe) => {
    const isAdvanced = Boolean(recipe.isAdvanced);
    const isDiscovered = !isAdvanced || learnedRecipeIds.has(recipe.id);

    return {
      id: recipe.id,
      skillType: recipe.skillType,
      requiredLevel: recipe.requiredLevel,
      resultTemplate: recipe.resultTemplate,
      isAdvanced,
      isDiscovered,
      discoveryHint: isDiscovered ? null : buildRecipeDiscoveryHint(recipe.mobFamily),
      soulbound: Boolean(recipe.soulbound),
      mobFamilyId: recipe.mobFamilyId ?? null,
      turnCost: recipe.turnCost,
      materials: parseMaterials(recipe.materials),
      materialTemplates: [] as MaterialTemplateSummary[],
      xpReward: recipe.xpReward,
    };
  });

  // Attach material template metadata for UI convenience
  const allMaterialIds = new Set<string>();
  for (const recipe of visible) {
    for (const material of recipe.materials) allMaterialIds.add(material.templateId);
  }

  const materialIds = Array.from(allMaterialIds);
  const templates = materialIds.length > 0
    ? await prisma.itemTemplate.findMany({
        where: { id: { in: materialIds } },
        select: { id: true, name: true, itemType: true, stackable: true },
      })
    : [];
  const byId = new Map(templates.map((template) => [template.id, template]));

  for (const recipe of visible) {
    recipe.materialTemplates = recipe.materials
      .map((material: CraftingMaterial) => byId.get(material.templateId))
      .filter((template): template is MaterialTemplateSummary => Boolean(template));
  }

  return {
    recipes: visible,
    zoneCraftingLevel: currentZone ? currentZone.maxCraftingLevel : 0,
    zoneName: currentZone?.name ?? null,
    craftOrders,
  };
}
