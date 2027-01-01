import { ACHIEVEMENTS_BY_ID } from '@pocketrealm/shared/constants/achievementDefinitions';
import { prisma, Prisma } from '@pocketrealm/database';
import {
  GUILD_CONTRACT_DEFINITIONS,
  GUILD_CONTRACT_CONSTANTS,
  getAllMobPrefixes,
} from '@pocketrealm/shared';

import { shouldResetWindowCap } from '@pocketrealm/game-engine';
import { AppError } from '../middleware/errorHandler';
import { emitAchievementNotifications } from './achievementService';
import { invalidateEquipmentCache, unequipGearWithAttributes } from './equipmentService';
import { getGameNumbers } from './gameNumbersService';
import { assertNotOverEncumbered } from './inventoryService';
import { getWeekStart, getLevelBracket } from '../utils/dateHelpers';
import { randomIntInclusive } from '../utils/random';
import { lockGuild, lockPlayers } from '../utils/rowLocks';
import { invalidateZoneIdCache } from './zoneService';

import type { GameNumbers, ShopItemData } from '@pocketrealm/shared';

interface PurchaseParams {
  targetZoneId?: string;
  targetMobTemplateId?: string;
  targetContractId?: string;
}

export async function getShopItems(playerId: string) {
  const [items, questState, purchases, activeBuffs] = await Promise.all([
    prisma.shopItem.findMany({ where: { enabled: true }, orderBy: { sortOrder: 'asc' } }),
    prisma.playerQuestState.findUnique({ where: { playerId } }),
    prisma.playerShopPurchase.findMany({ where: { playerId }, select: { shopItemId: true, purchasedAt: true } }),
    prisma.playerBuff.findMany({ where: { playerId }, select: { buffType: true } }),
  ]);

  const questTokens = questState?.questTokens ?? 0;
  const weekStart = getWeekStart(new Date());

  // Count purchases per item
  const weeklyCountMap = new Map<string, number>();
  const allTimeCountMap = new Map<string, number>();
  for (const p of purchases) {
    allTimeCountMap.set(p.shopItemId, (allTimeCountMap.get(p.shopItemId) ?? 0) + 1);
    if (p.purchasedAt >= weekStart) {
      weeklyCountMap.set(p.shopItemId, (weeklyCountMap.get(p.shopItemId) ?? 0) + 1);
    }
  }

  const activeBuffTypes = new Set(activeBuffs.map((b) => b.buffType));

  const mapped: ShopItemData[] = items.map((item) => {
    const purchasedThisWeek = weeklyCountMap.get(item.id) ?? 0;
    const purchasedAllTime = allTimeCountMap.get(item.id) ?? 0;
    const hasBuff = item.buffType ? activeBuffTypes.has(item.buffType) : false;

    const withinWeekly = item.weeklyLimit == null || purchasedThisWeek < item.weeklyLimit;
    const withinLifetime = item.lifetimeLimit == null || purchasedAllTime < item.lifetimeLimit;
    const noBuffStacking = !hasBuff;
    const canAfford = questTokens >= item.cost;

    return {
      id: item.id,
      key: item.key,
      name: item.name,
      description: item.description,
      cost: item.cost,
      category: item.category as ShopItemData['category'],
      weeklyLimit: item.weeklyLimit,
      lifetimeLimit: item.lifetimeLimit,
      buffType: item.buffType,
      buffValue: item.buffValue,
      buffUses: item.buffUses,
      enabled: true,
      sortOrder: item.sortOrder,
      purchasesThisWeek: purchasedThisWeek,
      purchasesLifetime: purchasedAllTime,
      canPurchase: canAfford && withinWeekly && withinLifetime && noBuffStacking,
    };
  });

  return { items: mapped, questTokens };
}

export async function purchaseItem(playerId: string, shopItemId: string, params?: PurchaseParams) {
  const item = await prisma.shopItem.findUnique({ where: { id: shopItemId } });
  if (!item || !item.enabled) {
    throw new AppError(404, 'Shop item not found', 'SHOP_ITEM_NOT_FOUND');
  }

  const numbers = await getGameNumbers();
  const result = await prisma.$transaction(async (tx) => {
    // Tokens, limits and buffs below are checked before they change
    await lockPlayers(tx, playerId);

    const questState = await tx.playerQuestState.findUnique({ where: { playerId } });
    if (!questState || questState.questTokens < item.cost) {
      throw new AppError(400, 'Not enough quest tokens', 'INSUFFICIENT_TOKENS');
    }

    const now = new Date();
    const weekStart = getWeekStart(now);

    // Check weekly limit
    if (item.weeklyLimit != null) {
      const weeklyCount = await tx.playerShopPurchase.count({
        where: { playerId, shopItemId, purchasedAt: { gte: weekStart } },
      });
      if (weeklyCount >= item.weeklyLimit) {
        throw new AppError(400, 'Weekly purchase limit reached', 'WEEKLY_LIMIT_REACHED');
      }
    }

    // Check lifetime limit
    if (item.lifetimeLimit != null) {
      const lifetimeCount = await tx.playerShopPurchase.count({
        where: { playerId, shopItemId },
      });
      if (lifetimeCount >= item.lifetimeLimit) {
        throw new AppError(400, 'Lifetime purchase limit reached', 'LIFETIME_LIMIT_REACHED');
      }
    }

    // Check buff stacking
    if (item.buffType) {
      const existingBuff = await tx.playerBuff.findUnique({
        where: { playerId_buffType: { playerId, buffType: item.buffType } },
      });
      if (existingBuff) {
        throw new AppError(400, 'Buff already active', 'BUFF_ALREADY_ACTIVE');
      }
    }

    // Deduct tokens
    const updatedState = await tx.playerQuestState.update({
      where: { playerId },
      data: { questTokens: { decrement: item.cost } },
    });

    // Record purchase
    await tx.playerShopPurchase.create({
      data: { playerId, shopItemId },
    });

    // Apply effect based on item key/category
    const effect = await applyEffect(tx, playerId, item, numbers, params);

    return { newBalance: updatedState.questTokens, itemKey: item.key, effect };
  });

  if (result.effect.type === 'attribute_reset') {
    await invalidateEquipmentCache(playerId);
  }

  // Invalidate zone cache after teleport/hearthstone effects
  if (result.effect?.type === 'teleport' || result.effect?.type === 'hearthstone') {
    await invalidateZoneIdCache(playerId);
  }

  // Emit achievement notification after transaction commits (for prestige titles)
  if (result.effect?.type === 'prestige' && result.effect?.achievementId) {
    const def = ACHIEVEMENTS_BY_ID.get(result.effect.achievementId as string);
    if (def) {
      void emitAchievementNotifications(playerId, [def]);
    }
  }

  return { success: true, ...result };
}

async function applyEffect(tx: Prisma.TransactionClient, playerId: string, item: { key: string; buffType: string | null; buffValue: number | null; buffUses: number | null; id: string }, numbers: GameNumbers, params?: PurchaseParams): Promise<Record<string, unknown>> {
  switch (item.key) {
    // === Reset category ===
    case 'attribute_reset_scroll':
      return applyAttributeReset(tx, playerId, numbers);
    case 'talent_reset_scroll':
      return applyTalentReset(tx, playerId);
    case 'efficiency_reset_scroll':
      return applyEfficiencyReset(tx, playerId);

    // === Utility category ===
    case 'teleport_scroll':
      return applyTeleport(tx, playerId, params?.targetZoneId);
    case 'hearthstone':
      return applyHearthstone(tx, playerId);
    case 'bestiary_tome':
      return applyBestiaryTome(tx, playerId, params?.targetMobTemplateId);
    case 'recipe_scroll':
      return applyRecipeScroll(tx, playerId);
    case 'guild_contract_reroll':
      return applyContractReroll(tx, playerId, params?.targetContractId);

    // === Prestige / title items ===
    case 'title_questmaster':
      return applyPrestigeTitle(tx, playerId, 'shop_title_questmaster');
    case 'title_token_hoarder':
      return applyPrestigeTitle(tx, playerId, 'shop_title_token_hoarder');

    default:
      // Buff/upgrade items
      if (item.buffType && item.buffValue != null && item.buffUses != null) {
        return applyBuff(tx, playerId, item);
      }
      return { type: 'unknown' };
  }
}

async function applyPrestigeTitle(tx: Prisma.TransactionClient, playerId: string, achievementId: string) {
  // Create the achievement record so the title becomes available via the title system
  await tx.playerAchievement.upsert({
    where: { playerId_achievementId: { playerId, achievementId } },
    create: { playerId, achievementId },
    update: {},
  });
  return { type: 'prestige', achievementId };
}

async function applyBuff(tx: Prisma.TransactionClient, playerId: string, item: { buffType: string | null; buffUses: number | null; buffValue: number | null; id: string }) {
  await tx.playerBuff.create({
    data: {
      playerId,
      buffType: item.buffType!,
      remainingUses: item.buffUses!,
      bonusValue: item.buffValue!,
      shopItemId: item.id,
    },
  });
  return { type: 'buff', buffType: item.buffType, uses: item.buffUses, value: item.buffValue };
}

async function applyAttributeReset(tx: Prisma.TransactionClient, playerId: string, numbers: GameNumbers) {
  // The purchase holds the player, so until the commit nobody can spend points or put gear on that asks for them.
  const player = await tx.player.findUnique({
    where: { id: playerId },
    select: { attributes: true, attributePoints: true },
  });
  if (!player) throw new AppError(404, 'Player not found', 'PLAYER_NOT_FOUND');

  const attrs = player.attributes as Record<string, number>;
  const totalPoints = Object.values(attrs).reduce((sum: number, v: number) => sum + v, 0);

  const resetAttrs: Record<string, number> = {};
  for (const key of Object.keys(attrs)) {
    resetAttrs[key] = 0;
  }

  await tx.player.update({
    where: { id: playerId },
    data: {
      attributes: resetAttrs,
      attributePoints: { increment: totalPoints },
    },
  });

  // Otherwise a player could put plate on, reset, and keep it without strength.
  await unequipGearWithAttributes(playerId, numbers, tx);

  return { type: 'attribute_reset', refundedPoints: totalPoints };
}

async function applyTalentReset(tx: Prisma.TransactionClient, playerId: string) {
  await tx.skillPointAllocation.upsert({
    where: { playerId },
    update: { allocations: {} },
    create: { playerId, allocations: {} },
  });
  return { type: 'talent_reset' };
}

async function applyEfficiencyReset(tx: Prisma.TransactionClient, playerId: string) {
  // Only allow reset if the XP window has naturally expired to prevent mid-window XP doubling
  const skill = await tx.playerSkill.findFirst({
    where: { playerId },
    orderBy: { lastXpResetAt: 'desc' },
    select: { lastXpResetAt: true },
  });
  if (skill?.lastXpResetAt && !shouldResetWindowCap(skill.lastXpResetAt)) {
    throw new AppError(400, 'XP efficiency window is still active', 'WINDOW_NOT_EXPIRED');
  }

  await tx.playerSkill.updateMany({
    where: { playerId },
    data: { dailyXpGained: 0 },
  });
  return { type: 'efficiency_reset' };
}

async function applyTeleport(tx: Prisma.TransactionClient, playerId: string, targetZoneId?: string) {
  if (!targetZoneId) {
    throw new AppError(400, 'Target zone required', 'MISSING_TARGET_ZONE');
  }

  // Enforce same travel restrictions as normal zone travel (use tx for TOCTOU safety)
  const player = await tx.player.findUnique({
    where: { id: playerId },
    select: { isRecovering: true, currentHp: true, currentZoneId: true },
  });
  if (!player) throw new AppError(404, 'Player not found', 'PLAYER_NOT_FOUND');
  if (player.isRecovering || player.currentHp <= 0) {
    throw new AppError(400, 'Cannot teleport while recovering', 'IS_RECOVERING');
  }

  const activeMembership = await tx.guildExpeditionMember.findFirst({
    where: { playerId, expedition: { status: 'in_progress' } },
    select: { expeditionId: true },
  });
  if (activeMembership) {
    throw new AppError(400, 'Cannot perform this action while on an active expedition', 'EXPEDITION_LOCKED');
  }

  await assertNotOverEncumbered(playerId);

  const zone = await tx.zone.findUnique({ where: { id: targetZoneId } });
  if (!zone) throw new AppError(404, 'Zone not found', 'ZONE_NOT_FOUND');

  const discovery = await tx.playerZoneDiscovery.findFirst({
    where: { playerId, zoneId: targetZoneId },
  });
  if (!discovery) throw new AppError(400, 'Zone not discovered', 'ZONE_NOT_DISCOVERED');

  await tx.player.update({
    where: { id: playerId },
    data: { currentZoneId: targetZoneId, lastTravelledFromZoneId: player.currentZoneId ?? targetZoneId },
  });

  return { type: 'teleport', zoneId: targetZoneId, zoneName: zone.name };
}

async function applyHearthstone(tx: Prisma.TransactionClient, playerId: string) {
  // Enforce same travel restrictions as normal zone travel (use tx for TOCTOU safety)
  const player = await tx.player.findUnique({
    where: { id: playerId },
    select: { isRecovering: true, currentHp: true, homeTownId: true, currentZoneId: true },
  });
  if (!player) throw new AppError(404, 'Player not found', 'PLAYER_NOT_FOUND');
  if (player.isRecovering || player.currentHp <= 0) {
    throw new AppError(400, 'Cannot use hearthstone while recovering', 'IS_RECOVERING');
  }

  const activeMembership = await tx.guildExpeditionMember.findFirst({
    where: { playerId, expedition: { status: 'in_progress' } },
    select: { expeditionId: true },
  });
  if (activeMembership) {
    throw new AppError(400, 'Cannot perform this action while on an active expedition', 'EXPEDITION_LOCKED');
  }

  await assertNotOverEncumbered(playerId);

  if (!player.homeTownId) {
    throw new AppError(400, 'No home town set', 'NO_HOME_TOWN');
  }

  await tx.player.update({
    where: { id: playerId },
    data: { currentZoneId: player.homeTownId, lastTravelledFromZoneId: player.currentZoneId ?? player.homeTownId },
  });

  return { type: 'hearthstone', zoneId: player.homeTownId };
}

async function applyBestiaryTome(tx: Prisma.TransactionClient, playerId: string, targetMobTemplateId?: string) {
  if (!targetMobTemplateId) {
    throw new AppError(400, 'Target mob template required', 'MISSING_TARGET_MOB');
  }

  const mob = await tx.mobTemplate.findUnique({ where: { id: targetMobTemplateId } });
  if (!mob) throw new AppError(404, 'Mob template not found', 'MOB_NOT_FOUND');

  // Ensure base bestiary entry exists (discover the mob without inflating kills)
  const BESTIARY_DISCOVER_THRESHOLD = 1;
  const existing = await tx.playerBestiary.findUnique({
    where: { playerId_mobTemplateId: { playerId, mobTemplateId: targetMobTemplateId } },
  });
  if (!existing) {
    await tx.playerBestiary.create({
      data: { playerId, mobTemplateId: targetMobTemplateId, kills: BESTIARY_DISCOVER_THRESHOLD },
    });
  } else if (existing.kills < BESTIARY_DISCOVER_THRESHOLD) {
    await tx.playerBestiary.update({
      where: { playerId_mobTemplateId: { playerId, mobTemplateId: targetMobTemplateId } },
      data: { kills: BESTIARY_DISCOVER_THRESHOLD },
    });
  }

  // Ensure all prefix entries exist at full reveal threshold (10 kills reveals spell info)
  // Only raise kills to threshold, never lower actual kills
  const PREFIX_REVEAL_THRESHOLD = 10;
  const allPrefixes = getAllMobPrefixes();
  for (const prefix of allPrefixes) {
    const key = { playerId, mobTemplateId: targetMobTemplateId, prefix: prefix.key };
    const existingPrefix = await tx.playerBestiaryPrefix.findUnique({
      where: { playerId_mobTemplateId_prefix: key },
    });
    if (!existingPrefix) {
      await tx.playerBestiaryPrefix.create({
        data: { ...key, kills: PREFIX_REVEAL_THRESHOLD },
      });
    } else if (existingPrefix.kills < PREFIX_REVEAL_THRESHOLD) {
      await tx.playerBestiaryPrefix.update({
        where: { playerId_mobTemplateId_prefix: key },
        data: { kills: PREFIX_REVEAL_THRESHOLD },
      });
    }
  }

  return { type: 'bestiary_tome', mobName: mob.name, prefixCount: allPrefixes.length };
}

async function applyRecipeScroll(tx: Prisma.TransactionClient, playerId: string) {
  const [allRecipes, knownRecipes, skills] = await Promise.all([
    tx.craftingRecipe.findMany({
      where: { soulbound: true },
      include: { resultTemplate: { select: { name: true } } },
    }),
    tx.playerRecipe.findMany({ where: { playerId }, select: { recipeId: true } }),
    tx.playerSkill.findMany({ where: { playerId }, select: { skillType: true, level: true } }),
  ]);

  const knownIds = new Set(knownRecipes.map((r) => r.recipeId));
  const skillLevels = new Map(skills.map((s) => [s.skillType, s.level]));

  const eligible = allRecipes.filter((r) => {
    if (knownIds.has(r.id)) return false;
    const playerLevel = skillLevels.get(r.skillType) ?? 0;
    return playerLevel >= (r.requiredLevel ?? 0);
  });

  if (eligible.length === 0) {
    throw new AppError(400, 'No eligible recipes to learn', 'NO_ELIGIBLE_RECIPES');
  }

  const chosen = eligible[randomIntInclusive(0, eligible.length - 1)];
  await tx.playerRecipe.create({ data: { playerId, recipeId: chosen.id } });

  return { type: 'recipe_scroll', recipeName: chosen.resultTemplate.name };
}

async function applyContractReroll(tx: Prisma.TransactionClient, playerId: string, targetContractId?: string) {
  if (!targetContractId) {
    throw new AppError(400, 'Target contract required', 'MISSING_TARGET_CONTRACT');
  }

  // Verify player is in a guild with leader/officer role
  const membership = await tx.guildMember.findFirst({
    where: { playerId, role: { in: ['leader', 'officer'] } },
  });
  if (!membership) {
    throw new AppError(403, 'Must be guild leader or officer', 'INSUFFICIENT_GUILD_ROLE');
  }

  // A member can complete the contract at the same moment, or another officer can pick the same new one
  await lockGuild(tx, membership.guildId);

  // Find the target contract
  const contract = await tx.guildContract.findUnique({ where: { id: targetContractId } });
  if (!contract || contract.guildId !== membership.guildId || contract.status !== 'active') {
    throw new AppError(400, 'Invalid contract', 'INVALID_CONTRACT');
  }

  // Get all active contracts to exclude their keys
  const activeContracts = await tx.guildContract.findMany({
    where: { guildId: membership.guildId, status: 'active' },
    select: { contractKey: true },
  });
  const usedKeys = new Set(activeContracts.map((c) => c.contractKey));

  // Pick a random new definition excluding used keys
  const availableDefs = GUILD_CONTRACT_DEFINITIONS.filter((d) => !usedKeys.has(d.key));
  if (availableDefs.length === 0) {
    throw new AppError(400, 'No alternative contracts available', 'NO_CONTRACTS_AVAILABLE');
  }

  const newDef = availableDefs[randomIntInclusive(0, availableDefs.length - 1)];

  // Determine target value based on guild level bracket
  const guild = await tx.guild.findUnique({
    where: { id: membership.guildId },
    select: { level: true },
  });
  const bracket = getLevelBracket(guild?.level ?? 1);
  const targetValue = newDef.targets[bracket];

  const rewardGuildXp = randomIntInclusive(
    GUILD_CONTRACT_CONSTANTS.REWARD_GUILD_XP_MIN,
    GUILD_CONTRACT_CONSTANTS.REWARD_GUILD_XP_MAX,
  );
  const rewardTreasuryTurns = randomIntInclusive(
    GUILD_CONTRACT_CONSTANTS.REWARD_TREASURY_MIN,
    GUILD_CONTRACT_CONSTANTS.REWARD_TREASURY_MAX,
  );

  // Delete old contract, create new one with same timing
  await tx.guildContract.delete({ where: { id: targetContractId } });
  await tx.guildContract.create({
    data: {
      guildId: membership.guildId,
      contractKey: newDef.key,
      targetValue,
      weekStartedAt: contract.weekStartedAt,
      expiresAt: contract.expiresAt,
      rewardGuildXp,
      rewardTreasuryTurns,
    },
  });

  // Log the reroll
  await tx.guildLog.create({
    data: {
      guildId: membership.guildId,
      eventType: 'contract_rerolled',
      message: `Contract rerolled from ${contract.contractKey} to ${newDef.key}`,
      metadata: { oldKey: contract.contractKey, newKey: newDef.key, playerId },
    },
  });

  return { type: 'contract_reroll', oldKey: contract.contractKey, newKey: newDef.key };
}
