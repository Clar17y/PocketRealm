import { prisma } from '@pocketrealm/database';
import { EXPEDITION_CONSTANTS, type ExpeditionRoomType } from '@pocketrealm/shared';
import { logger } from '../logger';
import { lockExpedition, lockPlayers } from '../utils/rowLocks';
import { rollAndGrantLoot, enrichLootWithNames } from './lootService';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface ExpeditionContributor {
  playerId: string;
  roomDamage: number;
  roomHealing: number;
}

interface ExpeditionLootDrop {
  itemTemplateId: string;
  quantity: number;
  rarity?: string;
  itemName?: string;
}

// ---------------------------------------------------------------------------
// Room Loot Distribution
// ---------------------------------------------------------------------------

/**
 * Distribute loot from a cleared expedition room, weighted by contribution.
 * Follows the same contribution-ratio pattern as bossLootService.
 */
export async function distributeRoomLoot(
  contributors: ExpeditionContributor[],
  roomType: ExpeditionRoomType,
  tier: number,
  mobTemplateIds: string[],
): Promise<Record<string, { loot: ExpeditionLootDrop[] }>> {
  const result: Record<string, { loot: ExpeditionLootDrop[] }> = {};
  if (contributors.length === 0 || mobTemplateIds.length === 0) return result;

  // Calculate contribution scores (simple sum, matching boss pattern)
  const scores = contributors.map((c) => ({
    playerId: c.playerId,
    score: c.roomDamage + c.roomHealing,
  }));
  const totalContribution = scores.reduce((sum, s) => sum + s.score, 0);

  const lootMultiplier = EXPEDITION_CONSTANTS.LOOT_MULTIPLIER[roomType];
  const mobLevel = tier * 5; // approximate mob level from tier

  for (const contributor of contributors) {
    const playerScore = scores.find((s) => s.playerId === contributor.playerId)?.score ?? 0;
    const ratio =
      totalContribution > 0
        ? playerScore / totalContribution
        : 1 / contributors.length;

    // Scale drop chance by contribution ratio and room type multiplier
    // Clamp between 0.5 and 2.0 (same as boss loot)
    const dropMultiplier = Math.max(
      0.5,
      Math.min(2, ratio * contributors.length * lootMultiplier),
    );

    // Roll loot from each mob's drop table
    const allLoot: ExpeditionLootDrop[] = [];
    await tryStep('loot', { playerId: contributor.playerId }, async () => {
      for (const mobTemplateId of mobTemplateIds) {
        const drops = await rollAndGrantLoot(
          contributor.playerId,
          mobTemplateId,
          mobLevel,
          dropMultiplier,
        );
        const enriched = await enrichLootWithNames(drops);
        for (const drop of enriched) {
          allLoot.push({
            itemTemplateId: drop.itemTemplateId,
            quantity: drop.quantity,
            rarity: drop.rarity,
            itemName: drop.itemName ?? undefined,
          });
        }
      }
    });

    result[contributor.playerId] = { loot: allLoot };
  }

  return result;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Runs one step after the expedition has moved on. Nobody can repeat it then, so an error must not keep the other steps
 * from running.
 */
export async function tryStep(
  step: string,
  owner: { expeditionId: string } | { playerId: string },
  run: () => Promise<unknown>,
): Promise<void> {
  try {
    await run();
  } catch (err) {
    logger.error({ err, step, ...owner }, 'Expedition step failed');
  }
}

/** What each member gets for clearing a room of this type. */
export function getRoomTokens(roomType: ExpeditionRoomType, tier: number): number {
  return EXPEDITION_CONSTANTS.TOKENS_PER_ROOM[roomType] * (EXPEDITION_CONSTANTS.TOKEN_TIER_MULTIPLIER[tier - 1] ?? 1);
}

/** With an expedition, the tokens also count as earned in it. */
export async function addTokens(playerIds: string[], amount: number, expeditionId?: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // In an order of its own the update could deadlock with a fight between two of these players
    await lockPlayers(tx, ...playerIds);
    await tx.player.updateMany({
      where: { id: { in: playerIds } },
      data: { expeditionTokens: { increment: amount } },
    });
    if (!expeditionId) return;

    // The next room is open by now, and a round there changes the same members
    await lockExpedition(tx, expeditionId);
    await tx.guildExpeditionMember.updateMany({
      where: { expeditionId, playerId: { in: playerIds } },
      data: { tokensEarned: { increment: amount } },
    });
  });
}

// ---------------------------------------------------------------------------
// Room Token Awards
// ---------------------------------------------------------------------------

/**
 * Award expedition tokens to all members for clearing a room.
 * Returns the token amount per player.
 */
export async function awardRoomTokens(
  members: { playerId: string }[],
  roomType: ExpeditionRoomType,
  tier: number,
  expeditionId?: string,
): Promise<number> {
  const tokens = getRoomTokens(roomType, tier);
  await addTokens(members.map((m) => m.playerId), tokens, expeditionId);
  return tokens;
}

// ---------------------------------------------------------------------------
// Completion Bonus
// ---------------------------------------------------------------------------

/**
 * Award a completion bonus in tokens based on cumulative room value.
 * Returns the bonus token amount per player.
 */
export async function awardCompletionBonus(
  members: { playerId: string }[],
  tier: number,
  roomTypes: ExpeditionRoomType[],
  expeditionId?: string,
): Promise<number> {
  // Sum the token value of every room
  const totalRoomTokens = roomTypes.reduce((sum, roomType) => sum + getRoomTokens(roomType, tier), 0);

  const bonusTokens = Math.floor(
    totalRoomTokens * EXPEDITION_CONSTANTS.COMPLETION_BONUS_MULTIPLIER,
  );

  if (bonusTokens <= 0) return 0;

  await addTokens(members.map((m) => m.playerId), bonusTokens, expeditionId);
  return bonusTokens;
}
