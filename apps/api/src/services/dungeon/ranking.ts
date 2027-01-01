import { prisma, type Prisma } from '@pocketrealm/database';
import { DUNGEON_CONSTANTS, type DungeonRankingRow } from '@pocketrealm/shared';

/** Keeps how deep a player has been in a week. Only a deeper floor changes it, so the time is that of the first visit. */
export async function recordDungeonDepthTx(
  tx: Prisma.TransactionClient,
  week: string,
  playerId: string,
  depth: number,
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "dungeon_records" ("week", "player_id", "depth", "reached_at")
    VALUES (${week}, ${playerId}, ${depth}, now() AT TIME ZONE 'UTC')
    ON CONFLICT ("week", "player_id") DO UPDATE SET "depth" = EXCLUDED."depth", "reached_at" = EXCLUDED."reached_at"
    WHERE "dungeon_records"."depth" < EXCLUDED."depth"`;
}

/**
 * The deepest players of a week, and the place of this one. Computer players don't really go down: their depth and the
 * moment in the week when they get there follow from their id and the week, so every server shows the same.
 */
export async function getDungeonRanking(
  week: string,
  playerId: string,
  seasonId: string | null,
): Promise<{ ranking: DungeonRankingRow[]; ownRank: DungeonRankingRow | null }> {
  const { BOT_DEPTH, RANKING_SIZE } = DUNGEON_CONSTANTS;
  const sides = BOT_DEPTH.dice + 1;
  const rows = await prisma.$queryRaw<DungeonRankingRow[]>`
    WITH "entries" AS (
      SELECT r."player_id", r."depth", r."reached_at"
      FROM "dungeon_records" r
      JOIN "players" p ON p."id" = r."player_id"
      WHERE r."week" = ${week} AND NOT p."is_bot" AND p."season_id" IS NOT DISTINCT FROM ${seasonId}
      UNION ALL
      SELECT
        p."id",
        ${BOT_DEPTH.lowest}::int + (get_byte(h."hash", 0) % ${sides}::int) * (get_byte(h."hash", 1) % ${sides}::int) / 2,
        ${week}::date + interval '7 days' * (((get_byte(h."hash", 2) * 256 + get_byte(h."hash", 3)) / 65536.0) ^ 2)::float8
      FROM "players" p
      CROSS JOIN LATERAL (SELECT decode(md5(p."id" || ':' || ${week}), 'hex') AS "hash") h
      WHERE p."is_bot" AND p."season_id" IS NOT DISTINCT FROM ${seasonId}
    ), "ranked" AS (
      SELECT
        "player_id", "depth",
        row_number() OVER (ORDER BY "depth" DESC, "reached_at", "player_id" COLLATE "C")::int AS "rank"
      FROM "entries"
      WHERE "reached_at" <= now() AT TIME ZONE 'UTC'
    )
    SELECT
      r."rank", p."id" AS "playerId", p."username", p."character_level" AS "characterLevel", p."is_bot" AS "isBot", r."depth"
    FROM "ranked" r
    JOIN "players" p ON p."id" = r."player_id"
    WHERE r."rank" <= ${RANKING_SIZE} OR p."id" = ${playerId}
    ORDER BY r."rank"`;
  return {
    ranking: rows.filter(({ rank }) => rank <= RANKING_SIZE),
    ownRank: rows.find((row) => row.playerId === playerId) ?? null,
  };
}
