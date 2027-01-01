import { prisma, type GuildContract, type Prisma } from '@pocketrealm/database';
import {
  GUILD_CONTRACT_DEFINITIONS,
  GUILD_CONTRACT_CONSTANTS,
  type GuildContractData,
  type GuildContractType,
} from '@pocketrealm/shared';
import { addGuildXp, checkGuildAchievementsForAllMembers } from './guildService';
import { togetherAfterCommit } from '../utils/actionEffects';
import { getWeekStart, getWeekEnd, getLevelBracket, selectWithCategorySpread } from '../utils/dateHelpers';
import { randomIntInclusive } from '../utils/random';
import { lockGuild } from '../utils/rowLocks';

function toContractData(row: {
  id: string;
  contractKey: string;
  targetValue: number;
  currentValue: number;
  status: string;
  rewardGuildXp: number;
  rewardTreasuryTurns: number;
  rewardRenown: number;
  weekStartedAt: Date;
  expiresAt: Date;
}): GuildContractData {
  const def = GUILD_CONTRACT_DEFINITIONS.find((d) => d.key === row.contractKey);
  return {
    id: row.id,
    contractKey: row.contractKey,
    name: def?.name ?? row.contractKey,
    targetValue: row.targetValue,
    currentValue: row.currentValue,
    status: row.status as 'active' | 'completed' | 'expired',
    rewardGuildXp: row.rewardGuildXp,
    rewardTreasuryTurns: row.rewardTreasuryTurns,
    rewardRenown: row.rewardRenown,
    weekStartedAt: row.weekStartedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Generate Weekly Contracts
// ---------------------------------------------------------------------------

function findWeeklyContracts(
  client: Prisma.TransactionClient,
  guildId: string,
  weekStart: Date,
): Promise<GuildContract[]> {
  return client.guildContract.findMany({
    where: {
      guildId,
      weekStartedAt: { gte: weekStart },
    },
    orderBy: { contractKey: 'asc' },
  });
}

export async function generateWeeklyContracts(guildId: string, now: Date = new Date()): Promise<GuildContractData[]> {
  const guild = await prisma.guild.findUnique({ where: { id: guildId }, select: { level: true } });
  if (!guild) return [];

  const weekStart = getWeekStart(now);
  const weekEnd = getWeekEnd(weekStart);
  const bracket = getLevelBracket(guild.level);
  const { CONTRACTS_PER_WEEK, MIN_CATEGORIES, REWARD_GUILD_XP_MIN, REWARD_GUILD_XP_MAX, REWARD_TREASURY_MIN, REWARD_TREASURY_MAX, REWARD_RENOWN_MIN, REWARD_RENOWN_MAX } = GUILD_CONTRACT_CONSTANTS;

  const selected = selectWithCategorySpread([...GUILD_CONTRACT_DEFINITIONS], CONTRACTS_PER_WEEK, MIN_CATEGORIES);

  const contracts = await prisma.$transaction(async (tx) => {
    // Several members can open the page at the same moment. The first one makes the contracts.
    await lockGuild(tx, guildId);
    const existing = await findWeeklyContracts(tx, guildId, weekStart);
    if (existing.length > 0) return existing;

    const created: GuildContract[] = [];
    for (const def of selected) {
      const contract = await tx.guildContract.create({
        data: {
          guildId,
          contractKey: def.key,
          targetValue: def.targets[bracket],
          currentValue: 0,
          status: 'active',
          rewardGuildXp: randomIntInclusive(REWARD_GUILD_XP_MIN, REWARD_GUILD_XP_MAX),
          rewardTreasuryTurns: randomIntInclusive(REWARD_TREASURY_MIN, REWARD_TREASURY_MAX),
          rewardRenown: randomIntInclusive(REWARD_RENOWN_MIN, REWARD_RENOWN_MAX),
          weekStartedAt: weekStart,
          expiresAt: weekEnd,
        },
      });
      created.push(contract);
    }

    await tx.guildLog.create({
      data: {
        guildId,
        eventType: 'contracts_generated',
        message: `${created.length} weekly contracts generated`,
      },
    });

    return created;
  });

  return contracts.map(toContractData);
}

// ---------------------------------------------------------------------------
// Get Active Contracts (with lazy generation)
// ---------------------------------------------------------------------------

export async function getActiveContracts(guildId: string, now: Date = new Date()): Promise<GuildContractData[]> {
  const weekStart = getWeekStart(now);

  const contracts = await findWeeklyContracts(prisma, guildId, weekStart);

  // If no contracts for this week, generate new ones
  if (contracts.length === 0) {
    // Mark old active contracts as expired
    await prisma.guildContract.updateMany({
      where: { guildId, status: 'active', expiresAt: { lt: now } },
      data: { status: 'expired' },
    });
    return generateWeeklyContracts(guildId, now);
  }

  return contracts.map(toContractData);
}

// ---------------------------------------------------------------------------
// Increment Contract Progress
// ---------------------------------------------------------------------------

/** All progress that an action makes counts together, as soon as the action is saved, but for the week in which it was made. */
export async function incrementContractProgress(
  guildId: string,
  contractType: GuildContractType,
  amount: number,
): Promise<void> {
  if (amount <= 0) return;
  const now = new Date();
  const key = `contract:${guildId}:${contractType}:${getWeekStart(now).getTime()}`;
  await togetherAfterCommit(key, amount, (amounts) => addProgress(guildId, contractType, now, amounts));
}

/** The amounts count one after the other: those that come after the completion of the contract are lost. */
async function addProgress(guildId: string, contractType: GuildContractType, now: Date, amounts: readonly number[]): Promise<void> {
  // Find the contract of that week. It can have expired since then, but the progress was made in time.
  const contract = await prisma.guildContract.findFirst({
    where: {
      guildId,
      contractKey: contractType,
      status: { not: 'completed' },
      weekStartedAt: { gte: getWeekStart(now), lte: now },
      expiresAt: { gt: now },
    },
  });

  if (!contract) return;

  const missing = contract.targetValue - contract.currentValue;
  const progress = amounts.reduce((sum, amount) => (sum < missing ? sum + amount : sum));

  // The database adds the progress, because several members can make some at the same time.
  const { currentValue } = await prisma.guildContract.update({
    where: { id: contract.id },
    data: { currentValue: { increment: progress } },
    select: { currentValue: true },
  });

  if (currentValue >= contract.targetValue) {
    // Contract completed — use optimistic locking to prevent double-completion
    const completed = await prisma.$transaction(async (tx) => {
      // An officer can replace the contract at the same moment, and needs the guild first
      await lockGuild(tx, guildId);

      // Only complete once (guards against concurrent completion)
      const { count } = await tx.guildContract.updateMany({
        where: { id: contract.id, status: { not: 'completed' } },
        data: { status: 'completed' },
      });
      if (count === 0) return false; // Another call already completed it

      // Award treasury + renown
      await tx.guild.update({
        where: { id: guildId },
        data: {
          treasuryTurns: { increment: contract.rewardTreasuryTurns },
          renown: { increment: contract.rewardRenown },
        },
      });

      await tx.guildLog.create({
        data: {
          guildId,
          eventType: 'contract_completed',
          message: `Contract "${GUILD_CONTRACT_DEFINITIONS.find((d) => d.key === contractType)?.name ?? contractType}" completed! +${contract.rewardGuildXp} Guild XP, +${contract.rewardTreasuryTurns} treasury turns, +${contract.rewardRenown} renown`,
          metadata: { contractKey: contractType, rewardXp: contract.rewardGuildXp, rewardTreasury: contract.rewardTreasuryTurns, rewardRenown: contract.rewardRenown },
        },
      });

      return true;
    });

    if (completed) {
      // Award guild XP (outside transaction since addGuildXp uses its own)
      await addGuildXp(guildId, contract.rewardGuildXp);

      // Fire-and-forget: check contract completion achievements for all members
      void checkGuildAchievementsForAllMembers(guildId, ['guildContractsCompleted']);
    }
  }
}

export { getWeekStart };
