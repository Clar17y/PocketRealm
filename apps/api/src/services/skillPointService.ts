import { ALWAYS_AVAILABLE_ACTION_IDS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { getAllTalentNodes, getTalentNode } from '@pocketrealm/shared/constants/talentTreeDefinitions';
import { prisma } from '@pocketrealm/database';
import {
  SKILL_POINT_CONSTANTS, CHARACTER_CONSTANTS, type SkillPointAllocationData } from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { spendPlayerTurnsTx } from './turnBankService';
import { skillPointAllocationsSchema } from '../utils/jsonColumnSchemas';
import { createForPlayer, lockPlayers } from '../utils/rowLocks';

/**
 * Pure helper: total skill points = points from leveling + starting bonus.
 * Level 1 is baseline so only levels above 1 generate leveling points.
 */
function computeTotalSkillPoints(skills: { level: number }[]): number {
  const fromLevels = skills.reduce((sum, s) => sum + (s.level - 1), 0) * SKILL_POINT_CONSTANTS.POINTS_PER_LEVEL;
  return fromLevels + CHARACTER_CONSTANTS.STARTING_SKILL_POINTS;
}

/** Fetch all skill levels from DB and compute total earned skill points. */
async function getTotalPointsEarned(playerId: string): Promise<number> {
  const skills = await prisma.playerSkill.findMany({
    where: { playerId },
    select: { level: true },
  });
  return computeTotalSkillPoints(skills);
}

/** Get the player's allocation record, creating one if it doesn't exist. */
async function getOrCreateAllocation(playerId: string): Promise<{ allocations: Record<string, number> }> {
  const record = await prisma.skillPointAllocation.findUnique({ where: { playerId } })
    ?? await createForPlayer(playerId, (tx) => tx.skillPointAllocation.upsert({
      where: { playerId },
      update: {},
      create: { playerId, allocations: {} },
    }));
  return { allocations: skillPointAllocationsSchema.catch({}).parse(record.allocations ?? {}) };
}

/** Pure helper: derive unlocked action ids from allocated talent nodes. */
export function deriveUnlockedActions(allocations: Record<string, number>): string[] {
  const unlockedActions: string[] = [];
  for (const nodeId of Object.keys(allocations)) {
    const node = getTalentNode(nodeId);
    if (node?.unlocksAction) unlockedActions.push(node.unlocksAction);
  }
  return unlockedActions;
}

/** Get current skill point state for a player. */
export async function getSkillPoints(playerId: string): Promise<SkillPointAllocationData> {
  const totalPointsEarned = await getTotalPointsEarned(playerId);
  const { allocations } = await getOrCreateAllocation(playerId);
  const totalPointsSpent = Object.values(allocations).reduce((sum, v) => sum + v, 0);
  const unlockedActions = deriveUnlockedActions(allocations);

  return {
    playerId,
    totalPointsEarned,
    totalPointsSpent,
    availablePoints: totalPointsEarned - totalPointsSpent,
    allocations,
    unlockedActions,
  };
}

/** Allocate points to a talent node (atomic transaction to prevent double-spend). */
export async function allocatePoints(playerId: string, nodeId: string): Promise<SkillPointAllocationData> {
  const node = getTalentNode(nodeId);
  if (!node) throw new AppError(404, `Talent node '${nodeId}' not found`, 'NODE_NOT_FOUND');

  await prisma.$transaction(async (tx) => {
    // Concurrent requests wait until this transaction commits, preventing double-spend under READ COMMITTED
    // isolation. The player is held and not the allocation row, because that row can still be missing.
    await lockPlayers(tx, playerId);

    // Read state inside transaction for consistent snapshot
    const skills = await tx.playerSkill.findMany({
      where: { playerId },
      select: { level: true },
    });
    const totalPointsEarned = computeTotalSkillPoints(skills);

    const record = await tx.skillPointAllocation.findUnique({ where: { playerId } });
    const allocations: Record<string, number> = record
      ? skillPointAllocationsSchema.catch({}).parse(record.allocations ?? {})
      : skillPointAllocationsSchema.catch({}).parse((await tx.skillPointAllocation.create({ data: { playerId, allocations: {} } })).allocations ?? {});

    const totalPointsSpent = Object.values(allocations).reduce((sum: number, v: number) => sum + v, 0);
    const availablePoints = totalPointsEarned - totalPointsSpent;

    if (allocations[nodeId]) {
      throw new AppError(400, `Node '${nodeId}' is already unlocked`, 'ALREADY_ALLOCATED');
    }

    if (availablePoints < node.pointCost) {
      throw new AppError(
        400,
        `Not enough skill points (need ${node.pointCost}, have ${availablePoints})`,
        'INSUFFICIENT_POINTS',
      );
    }

    for (const prereq of node.prerequisites) {
      if (!allocations[prereq]) {
        throw new AppError(400, `Prerequisite '${prereq}' not unlocked`, 'PREREQUISITE_NOT_MET');
      }
    }

    if (node.skillLevelGate) {
      const skill = await tx.playerSkill.findFirst({
        where: { playerId, skillType: node.skillLevelGate.skill },
        select: { level: true },
      });
      const level = skill?.level ?? 1;
      if (level < node.skillLevelGate.level) {
        throw new AppError(
          400,
          `Requires ${node.skillLevelGate.skill} level ${node.skillLevelGate.level} (current: ${level})`,
          'SKILL_GATE_NOT_MET',
        );
      }
    }

    const newAllocations = { ...allocations, [nodeId]: node.pointCost };
    await tx.skillPointAllocation.update({
      where: { playerId },
      data: { allocations: newAllocations as any },
    });
  });

  return getSkillPoints(playerId);
}

/** Respec: spend turns, reset all allocations. */
export async function respecPoints(
  playerId: string,
  now: Date = new Date(),
): Promise<SkillPointAllocationData> {
  await prisma.$transaction(async (tx) => {
    await lockPlayers(tx, playerId);

    const record = await tx.skillPointAllocation.findUnique({ where: { playerId } });
    const allocations = skillPointAllocationsSchema.catch({}).parse(record?.allocations ?? {});
    if (Object.keys(allocations).length === 0) {
      throw new AppError(400, 'No points to respec', 'NOTHING_TO_RESPEC');
    }

    await spendPlayerTurnsTx(tx, playerId, SKILL_POINT_CONSTANTS.RESPEC_TURN_COST, now);
    await tx.skillPointAllocation.update({
      where: { playerId },
      data: { allocations: {} },
    });
  });

  return getSkillPoints(playerId);
}

/** Get all action IDs unlocked by the player (base actions + talent unlocks). */
export async function getUnlockedActions(playerId: string): Promise<string[]> {
  const state = await getSkillPoints(playerId);
  return [
    ...ALWAYS_AVAILABLE_ACTION_IDS,
    ...state.unlockedActions,
  ];
}
