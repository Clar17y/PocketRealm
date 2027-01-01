import { prisma, type Prisma } from '@pocketrealm/database';
import { isInMemory } from './actionEffects';

/**
 * Holds players until the transaction ends. Another transaction that wants one of them waits, on every server.
 *
 * Read what you decide on after this call. Two transactions that lock in different orders can wait for each other, so
 * all servers use the same one: an expedition or a round of the wheel, players, their guild, its project, the members
 * of the expedition, an encounter site. For the same reason it is `NO KEY`: whoever adds a row for a player holds the
 * player's key, and the stronger `FOR UPDATE` would wait for that.
 *
 * An action in memory holds nobody until it saves, usually at its end. Then it locks the player first as well, and it
 * starts again if somebody else has changed what it was about (see `inOneGo`).
 */
export async function lockPlayers(tx: Prisma.TransactionClient, ...playerIds: string[]): Promise<void> {
  if (playerIds.length === 0 || isInMemory()) return;
  await tx.$queryRaw`SELECT id FROM "players" WHERE id = ANY(${playerIds}) ORDER BY id COLLATE "C" FOR NO KEY UPDATE`;
}

/**
 * Holds every player of these accounts, for what belongs to the account: friends and blocks. An account has a player in
 * each season, and two requests can name different ones.
 */
export async function lockAccounts(tx: Prisma.TransactionClient, ...accountIds: string[]): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "players" WHERE account_id = ANY(${accountIds}) ORDER BY id COLLATE "C" FOR NO KEY UPDATE`;
}

/**
 * Creates a row that a player only gets when somebody first needs it. Two who attack the player can need it at the
 * same moment, also on two servers.
 */
export async function createForPlayer<Row>(
  playerId: string,
  upsert: (tx: Prisma.TransactionClient) => Promise<Row>,
): Promise<Row> {
  return prisma.$transaction(async (tx) => {
    await lockPlayers(tx, playerId);
    return upsert(tx);
  });
}

/** Holds a guild until the transaction ends. See `lockPlayers` for the order. */
export async function lockGuild(tx: Prisma.TransactionClient, guildId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "guilds" WHERE id = ${guildId} FOR NO KEY UPDATE`;
}

/** Holds an expedition until the transaction ends. See `lockPlayers` for the order. */
export async function lockExpedition(tx: Prisma.TransactionClient, expeditionId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "guild_expeditions" WHERE id = ${expeditionId} FOR NO KEY UPDATE`;
}

/** Holds an encounter site until the transaction ends. See `lockPlayers` for the order. */
export async function lockEncounterSite(tx: Prisma.TransactionClient, siteId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "encounter_sites" WHERE id = ${siteId} FOR NO KEY UPDATE`;
}

/** Holds the names and tags of all guilds until the transaction ends. Every server must use the same two numbers. */
export async function lockGuildNames(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(71001, 1)::text`;
}
