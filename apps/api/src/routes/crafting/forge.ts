import { Router } from 'express';
import { Prisma, prisma } from '@pocketrealm/database';
import { createActivityLog } from '../../services/activityLogService';
import type { ItemStats } from '@pocketrealm/shared';
import {
  addStats,
  calculateForgeUpgradeSuccessChance,
  getForgeRerollCost,
  getForgeUpgradeCost,
  getNextRarity,
  rollBonusStats,
  rollBonusStatsForRarity,
} from '@pocketrealm/game-engine';
import { AppError } from '../../middleware/errorHandler';
import { getPlayerProgressionState } from '../../services/attributesService';
import { getBuffValue, hasActiveBuff, consumeBuff, consumeBuffStandalone } from '../../services/buffService';
import { asyncHandler } from '../../utils/asyncHandler';
import { getEquipmentStats } from '../../services/equipmentService';
import { spendWithTaxTx, taxInfoFromResult } from '../../services/guildTaxService';
import { assertNotRecovering, getOwnedItem, trackAchievements } from '../../utils/routeHelpers.js';
import { toInventoryItemDTO, fetchInventoryMeta, fetchBuffDTOs, buildInventoryStateUpdates } from '../../services/stateUpdateHelpers';
import {
  parseItemRarity,
  normalizeBonusStats,
  getZoneCraftingLevel,
  assertZoneAllowsCrafting,
  getRecipeDiscountedCost,
  getValidatedSacrificialItem,
  takeUnwornItems,
  forgeUpgradeSchema,
  forgeRerollSchema,
} from '../../services/crafting/helpers';
import { checkActivityLockout } from '../../services/expeditionLockoutService';
import { createEndpointLimiter } from '../../middleware/rateLimiter';
import { requireActiveSeason } from '../../middleware/seasonGuard';

export const forgeRouter = Router();
forgeRouter.use(createEndpointLimiter('crafting', 60_000, 20));
forgeRouter.use(requireActiveSeason);

/**
 * POST /api/v1/crafting/forge/upgrade
 * Attempt to upgrade item rarity by one tier. Failure destroys the item.
 */
forgeRouter.post('/upgrade', asyncHandler(async (req, res) => {
    const playerId = req.player!.playerId;
    const body = forgeUpgradeSchema.parse(req.body);

    await checkActivityLockout(playerId);
    await assertNotRecovering(playerId);

    const zone = await getZoneCraftingLevel(playerId);
    assertZoneAllowsCrafting(zone);

    const item = await getOwnedItem(playerId, body.itemId, {
      requireWeaponOrArmor: true,
      requireNotStacked: true,
      requireNotEquipped: true,
    });

    const currentRarity = parseItemRarity(item.rarity);
    const nextRarity = getNextRarity(currentRarity);

    const baseUpgradeCost = getForgeUpgradeCost(currentRarity);
    if (!nextRarity || baseUpgradeCost === null) {
      throw new AppError(400, 'Legendary items cannot be upgraded', 'MAX_RARITY');
    }

    const upgradeCost = await getRecipeDiscountedCost(playerId, item.templateId, baseUpgradeCost);

    const sacrificial = await getValidatedSacrificialItem({
      playerId,
      targetItemId: item.id,
      sacrificialItemId: body.sacrificialItemId,
      rarity: currentRarity,
      itemType: item.template.itemType,
      action: 'upgrade',
    });

    const { turnSpend, taxResult } = await prisma.$transaction(async (tx) => {
      const { turnSpend: spent, taxResult: tax } = await spendWithTaxTx(tx, playerId, upgradeCost);
      if (!await takeUnwornItems(tx, playerId, [sacrificial.id])) {
        throw new AppError(409, 'Sacrificial item is no longer available', 'FORGE_SACRIFICE_UNAVAILABLE');
      }
      return { turnSpend: spent, taxResult: tax };
    });
    const [equipmentStats, progression] = await Promise.all([
      getEquipmentStats(playerId),
      getPlayerProgressionState(playerId),
    ]);
    const totalLuck = equipmentStats.luck + progression.attributes.luck;
    const successChance = calculateForgeUpgradeSuccessChance(currentRarity, totalLuck);
    if (successChance === null) {
      throw new AppError(400, 'Legendary items cannot be upgraded', 'MAX_RARITY');
    }

    // Check forge buffs from quest shop
    const forgeLuckBonus = await getBuffValue(playerId, 'forge_luck');
    const hasForgeProtection = await hasActiveBuff(playerId, 'forge_protection');

    // forge_luck uses multiplicative bonus (2.0 = double chance), unlike other buffs which are additive
    let adjustedChance = successChance;
    if (forgeLuckBonus > 0) {
      adjustedChance = Math.min(1, adjustedChance * forgeLuckBonus);
    }

    const roll = Math.random();
    const success = roll < adjustedChance;

    // --- Achievement stat tracking ---
    await trackAchievements(playerId, { totalForgeUpgrades: 1 });

    if (success) {
      const gear = { ...item.template, baseStats: item.template.baseStats as ItemStats | null };
      const existingBonusStats = normalizeBonusStats(item.bonusStats);
      const addedBonusStats = rollBonusStats(gear, 1, existingBonusStats);
      if (!addedBonusStats) {
        throw new AppError(400, 'No eligible bonus stats for this item', 'INVALID_ITEM');
      }
      const upgradedBonusStats = addStats(existingBonusStats, addedBonusStats);

      await prisma.item.update({
        where: { id: item.id },
        data: {
          rarity: nextRarity,
          bonusStats: upgradedBonusStats as Prisma.InputJsonObject,
        },
      });

      // Consume forge_luck on success (it modified the chance); forge_protection not consumed (wasn't needed)
      const [log, inventoryMeta] = await Promise.all([
        createActivityLog({
          playerId,
          activityType: 'forge_upgrade',
          turnsSpent: turnSpend.spent,
          result: {
            itemId: item.id,
            templateId: item.templateId,
            fromRarity: currentRarity,
            toRarity: nextRarity,
            success: true,
            successChance,
            adjustedChance,
            roll,
            luckStat: totalLuck,
            buffUsed: forgeLuckBonus > 0 ? 'forge_luck' : hasForgeProtection ? 'forge_protection' : null,
            sacrificialItem: {
              itemId: sacrificial.id,
              templateId: sacrificial.templateId,
              rarity: sacrificial.rarity,
            },
            previousBonusStats: item.bonusStats ?? null,
            addedBonusStats,
            bonusStats: upgradedBonusStats,
          },
        }),
        fetchInventoryMeta(playerId),
      ]);

      if (forgeLuckBonus > 0) await consumeBuffStandalone(playerId, 'forge_luck');
      const buffs = (forgeLuckBonus > 0) ? await fetchBuffDTOs(playerId) : undefined;

      const updatedDTO = toInventoryItemDTO(
        { ...item, rarity: nextRarity, bonusStats: upgradedBonusStats as Record<string, number> },
        null,
      );

      res.json({
        logId: log.id,
        turns: turnSpend,
        forge: {
          action: 'upgrade',
          success: true,
          destroyed: false,
          protected: false,
          itemId: item.id,
          fromRarity: currentRarity,
          toRarity: nextRarity,
          successChance,
          adjustedChance,
          roll,
          sacrificialItemId: sacrificial.id,
          addedBonusStats,
          bonusStats: upgradedBonusStats,
          buffUsed: forgeLuckBonus > 0 ? 'forge_luck' : hasForgeProtection ? 'forge_protection' : null,
        },
        tax: taxInfoFromResult(taxResult),
        stateUpdates: {
          ...buildInventoryStateUpdates({
            removed: [sacrificial.id],
            updated: [updatedDTO],
            inventoryUsedSlots: inventoryMeta.inventoryUsedSlots,
          }),
          ...(buffs && { buffs }),
        },
      });
      return;
    }

    const destroyed = !hasForgeProtection;
    const destroyedItemSnapshot = {
      itemId: item.id,
      templateId: item.templateId,
      rarity: currentRarity,
      bonusStats: item.bonusStats ?? null,
      currentDurability: item.currentDurability,
      maxDurability: item.maxDurability,
    };

    if (destroyed) {
      await prisma.item.delete({ where: { id: item.id } });
    }

    const removedIds = [sacrificial.id, ...(destroyed ? [item.id] : [])];

    const [log, inventoryMeta] = await Promise.all([
      createActivityLog({
        playerId,
        activityType: 'forge_upgrade',
        turnsSpent: turnSpend.spent,
        result: {
          itemId: item.id,
          templateId: item.templateId,
          fromRarity: currentRarity,
          toRarity: nextRarity,
          success: false,
          successChance,
          adjustedChance,
          roll,
          luckStat: totalLuck,
          buffUsed: hasForgeProtection ? 'forge_protection' : forgeLuckBonus > 0 ? 'forge_luck' : null,
          sacrificialItem: {
            itemId: sacrificial.id,
            templateId: sacrificial.templateId,
            rarity: sacrificial.rarity,
          },
          outcome: destroyed ? 'destroyed' : 'protected',
          destroyedItem: destroyed ? destroyedItemSnapshot : undefined,
        },
      }),
      fetchInventoryMeta(playerId),
    ]);

    // Consume buffs after failed forge
    const consumedBuff = forgeLuckBonus > 0 || hasForgeProtection;
    if (forgeLuckBonus > 0) await consumeBuffStandalone(playerId, 'forge_luck');
    if (hasForgeProtection) await consumeBuffStandalone(playerId, 'forge_protection');
    const buffs = consumedBuff ? await fetchBuffDTOs(playerId) : undefined;

    res.json({
      logId: log.id,
      turns: turnSpend,
      forge: {
        action: 'upgrade',
        success: false,
        destroyed,
        protected: hasForgeProtection,
        itemId: item.id,
        fromRarity: currentRarity,
        toRarity: nextRarity,
        successChance,
        adjustedChance,
        roll,
        sacrificialItemId: sacrificial.id,
        buffUsed: hasForgeProtection ? 'forge_protection' : forgeLuckBonus > 0 ? 'forge_luck' : null,
      },
      tax: taxInfoFromResult(taxResult),
      stateUpdates: {
        ...buildInventoryStateUpdates({
          removed: removedIds,
          inventoryUsedSlots: inventoryMeta.inventoryUsedSlots,
        }),
        ...(buffs && { buffs }),
      },
    });
}));

/**
 * POST /api/v1/crafting/forge/reroll
 * Re-roll all bonus stats for an Uncommon+ unequipped weapon/armor item.
 */
forgeRouter.post('/reroll', asyncHandler(async (req, res) => {
    const playerId = req.player!.playerId;
    const body = forgeRerollSchema.parse(req.body);

    await checkActivityLockout(playerId);
    await assertNotRecovering(playerId);

    const zone = await getZoneCraftingLevel(playerId);
    assertZoneAllowsCrafting(zone);

    const item = await getOwnedItem(playerId, body.itemId, {
      requireWeaponOrArmor: true,
      requireNotStacked: true,
      requireNotEquipped: true,
    });

    const rarity = parseItemRarity(item.rarity);
    const rerollCost = getForgeRerollCost(rarity);
    if (rerollCost === null) {
      throw new AppError(400, 'Only Uncommon+ items can be rerolled', 'MIN_RARITY_REQUIRED');
    }

    const sacrificial = await getValidatedSacrificialItem({
      playerId,
      targetItemId: item.id,
      sacrificialItemId: body.sacrificialItemId,
      rarity,
      templateId: item.templateId,
      action: 'reroll',
    });

    const { turnSpend, taxResult } = await prisma.$transaction(async (tx) => {
      const { turnSpend: spent, taxResult: tax } = await spendWithTaxTx(tx, playerId, rerollCost);
      if (!await takeUnwornItems(tx, playerId, [sacrificial.id])) {
        throw new AppError(409, 'Sacrificial item is no longer available', 'FORGE_SACRIFICE_UNAVAILABLE');
      }
      return { turnSpend: spent, taxResult: tax };
    });
    const gear = { ...item.template, baseStats: item.template.baseStats as ItemStats | null };
    const rerolledBonusStats = rollBonusStatsForRarity(gear, rarity);

    await prisma.item.update({
      where: { id: item.id },
      data: {
        bonusStats: rerolledBonusStats ? (rerolledBonusStats as Prisma.InputJsonObject) : Prisma.DbNull,
      },
    });

    const [log, inventoryMeta] = await Promise.all([
      createActivityLog({
        playerId,
        activityType: 'forge_reroll',
        turnsSpent: turnSpend.spent,
        result: {
          itemId: item.id,
          templateId: item.templateId,
          rarity,
          sacrificialItem: {
            itemId: sacrificial.id,
            templateId: sacrificial.templateId,
            rarity: sacrificial.rarity,
          },
          previousBonusStats: item.bonusStats ?? null,
          bonusStats: rerolledBonusStats ?? null,
        },
      }),
      fetchInventoryMeta(playerId),
    ]);

    const updatedDTO = toInventoryItemDTO(
      { ...item, bonusStats: (rerolledBonusStats as Record<string, number> | null) ?? null },
      null,
    );

    res.json({
      logId: log.id,
      turns: turnSpend,
      forge: {
        action: 'reroll',
        success: true,
        itemId: item.id,
        rarity,
        sacrificialItemId: sacrificial.id,
        bonusStats: rerolledBonusStats ?? null,
      },
      tax: taxInfoFromResult(taxResult),
      stateUpdates: buildInventoryStateUpdates({
        removed: [sacrificial.id],
        updated: [updatedDTO],
        inventoryUsedSlots: inventoryMeta.inventoryUsedSlots,
      }),
    });
}));
