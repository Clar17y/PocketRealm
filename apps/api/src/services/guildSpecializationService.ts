import { prisma, Prisma } from '@pocketrealm/database';
import {
  GUILD_CONSTANTS,
  GUILD_SPECIALIZATION_DEFINITIONS,
  type GuildSpecialization,
} from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { requireRole, toGuildData } from './guildService';
import { spendGuildTurnsTx } from './guildTaxService';
import { invalidateGuildModifiersForGuild } from './guildUpgradeService';

const VALID_PATHS = new Set<string>(GUILD_SPECIALIZATION_DEFINITIONS.map((s) => s.path));

// ---------------------------------------------------------------------------
// Select Specialization
// ---------------------------------------------------------------------------

export async function selectSpecialization(
  playerId: string,
  guildId: string,
  path: GuildSpecialization,
) {
  if (!VALID_PATHS.has(path)) {
    throw new AppError(400, 'Invalid specialization path', 'INVALID_SPECIALIZATION');
  }

  const membership = await requireRole(playerId, 'leader');
  if (membership.guildId !== guildId) {
    throw new AppError(403, 'Not in this guild', 'NOT_IN_GUILD');
  }
  const guild = membership.guild;

  if (guild.level < GUILD_CONSTANTS.SPECIALIZATION_UNLOCK_LEVEL) {
    throw new AppError(
      400,
      `Guild must be level ${GUILD_CONSTANTS.SPECIALIZATION_UNLOCK_LEVEL} to select a specialization`,
      'GUILD_LEVEL_TOO_LOW',
    );
  }

  const alreadyExists = new AppError(400, 'Guild already has a specialization. Use respec to change.', 'SPECIALIZATION_EXISTS');
  if (guild.specialization) throw alreadyExists;

  const specDef = GUILD_SPECIALIZATION_DEFINITIONS.find((s) => s.path === path)!;

  const updated = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const { count } = await tx.guild.updateMany({
      where: { id: guildId, specialization: null },
      data: { specialization: path },
    });
    if (count === 0) throw alreadyExists;

    await tx.guildLog.create({
      data: {
        guildId,
        eventType: 'specialization_selected',
        message: `${specDef.name} specialization selected`,
        metadata: { path },
      },
    });

    return tx.guild.findUniqueOrThrow({
      where: { id: guildId },
      include: { _count: { select: { members: true } } },
    });
  });

  await invalidateGuildModifiersForGuild(guildId);

  return toGuildData(updated);
}

// ---------------------------------------------------------------------------
// Respec Specialization
// ---------------------------------------------------------------------------

export async function respecSpecialization(
  playerId: string,
  guildId: string,
  newPath: GuildSpecialization,
) {
  if (!VALID_PATHS.has(newPath)) {
    throw new AppError(400, 'Invalid specialization path', 'INVALID_SPECIALIZATION');
  }

  const membership = await requireRole(playerId, 'leader');
  if (membership.guildId !== guildId) {
    throw new AppError(403, 'Not in this guild', 'NOT_IN_GUILD');
  }
  const guild = membership.guild;

  if (!guild.specialization) {
    throw new AppError(400, 'Guild has no specialization to respec from', 'NO_SPECIALIZATION');
  }

  const alreadySame = new AppError(400, 'Cannot respec to same specialization', 'SAME_SPECIALIZATION');
  if (guild.specialization === newPath) throw alreadySame;

  const cost = GUILD_CONSTANTS.SPECIALIZATION_RESPEC_COST;
  const specDef = GUILD_SPECIALIZATION_DEFINITIONS.find((s) => s.path === newPath)!;

  const updated = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await spendGuildTurnsTx(tx, guildId, cost, new AppError(
      400,
      `Insufficient treasury (need ${cost.toLocaleString()} turns)`,
      'INSUFFICIENT_TREASURY',
    ));

    // Again, because the same request can arrive twice, and the second one must not pay
    const { specialization: oldPath } = await tx.guild.findUniqueOrThrow({
      where: { id: guildId },
      select: { specialization: true },
    });
    if (oldPath === newPath) throw alreadySame;

    const result = await tx.guild.update({
      where: { id: guildId },
      data: { specialization: newPath },
      include: { _count: { select: { members: true } } },
    });

    await tx.guildLog.create({
      data: {
        guildId,
        eventType: 'specialization_respec',
        message: `Specialization changed from ${oldPath} to ${specDef.name} (cost: ${cost.toLocaleString()} turns)`,
        metadata: { oldPath, newPath, cost },
      },
    });

    return result;
  });

  await invalidateGuildModifiersForGuild(guildId);

  return toGuildData(updated);
}

// ---------------------------------------------------------------------------
// Get Specialization Status
// ---------------------------------------------------------------------------

export async function getSpecializationStatus(guildId: string) {
  const guild = await prisma.guild.findUnique({
    where: { id: guildId },
    select: { level: true, specialization: true },
  });
  if (!guild) throw new AppError(404, 'Guild not found', 'NOT_FOUND');

  if (!guild.specialization) return null;

  const specDef = GUILD_SPECIALIZATION_DEFINITIONS.find(
    (s) => s.path === guild.specialization,
  );
  if (!specDef) return null;

  // Find highest qualifying tier
  const qualifyingTiers = specDef.tiers.filter((t) => guild.level >= t.guildLevelGate);
  const activeTierDef = qualifyingTiers.sort((a, b) => b.tier - a.tier)[0];

  // Find next tier (if any)
  const nextTierDef = specDef.tiers.find(
    (t) => t.tier === (activeTierDef ? activeTierDef.tier + 1 : 1),
  );

  return {
    path: specDef.path,
    name: specDef.name,
    description: specDef.description,
    activeTier: activeTierDef?.tier ?? 0,
    bonuses: activeTierDef?.bonuses ?? [],
    nextTier: nextTierDef
      ? {
          tier: nextTierDef.tier,
          guildLevelGate: nextTierDef.guildLevelGate,
          bonuses: nextTierDef.bonuses,
        }
      : null,
  };
}
