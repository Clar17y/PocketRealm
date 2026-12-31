import { Prisma, prisma } from '@pocketrealm/database';
import { getAllMobPrefixes } from '@pocketrealm/shared';
import { CROWN_GROUPS, crownGroupForCategory, type CrownGroup } from './crownCategories';

// Counter-only keys that remain in the player_stats table
const COUNTER_KEYS = [
  'totalCrafts', 'totalRaresCrafted',
  'totalEpicsCrafted', 'totalLegendariesCrafted',
  'totalSalvages', 'totalForgeUpgrades',
  'totalGatheringActions', 'totalTurnsSpent',
  'totalDeaths', 'tutorialCompleted',
  'totalBetsPlaced', 'totalGoldWagered',
  'totalTurnsExchanged', 'peakGoldHeld',
] as const;
type CounterKey = typeof COUNTER_KEYS[number];

export type StatsIncrements = Partial<Record<CounterKey, number>>;

// All stat keys used by the achievement system
export type DerivedStatKey =
  | 'totalKills' | 'totalBossKills' | 'totalBossDamage'
  | 'totalPvpWins' | 'bestPvpWinStreak'
  | 'totalZonesDiscovered' | 'totalZonesFullyExplored'
  | 'totalRecipesLearned' | 'totalBestiaryCompleted'
  | 'totalUniqueMonsterKills'
  | 'highestCharacterLevel' | 'highestSkillLevel'
  | 'guildLevel' | 'guildContractsCompleted' | 'guildTurnsContributed' | 'guildMemberCount';

type CrownStatKey = `crowns_${CrownGroup}`;

export type StatKey = CounterKey | DerivedStatKey | CrownStatKey;

export type ResolvedStats = Record<StatKey, number>;

const TOTAL_PREFIX_COUNT = getAllMobPrefixes().length;

// ---------------------------------------------------------------------------
// Counter persistence (player_stats table — only non-derivable counters)
// ---------------------------------------------------------------------------

export async function incrementStats(playerId: string, increments: StatsIncrements) {
  const createData: Record<string, number> = {};
  const updateData: Record<string, { increment: number }> = {};

  for (const [key, value] of Object.entries(increments)) {
    if (value && value > 0) {
      createData[key] = value;
      updateData[key] = { increment: value };
    }
  }

  if (Object.keys(updateData).length === 0) return;

  return prisma.playerStats.upsert({
    where: { playerId },
    create: { playerId, ...createData },
    update: updateData,
  });
}

// ---------------------------------------------------------------------------
// Derived stat resolution — queries source-of-truth tables
// ---------------------------------------------------------------------------

/** Where some of the stats come from. */
interface Source {
  readonly keys: readonly StatKey[];
  readonly resolve: (playerId: string) => Promise<Partial<ResolvedStats>>;
}

function source<Key extends StatKey>(
  keys: readonly Key[],
  resolve: (playerId: string) => Promise<Record<Key, number>>,
): Source {
  return { keys, resolve };
}

const SOURCES: readonly Source[] = [
  source(COUNTER_KEYS, async (playerId) => {
    const counters = await prisma.playerStats.findUnique({ where: { playerId } });
    return Object.fromEntries(COUNTER_KEYS.map((key) => [key, counters?.[key] ?? 0])) as Record<CounterKey, number>;
  }),
  source(['totalKills', 'totalUniqueMonsterKills'], async (playerId) => {
    const mobs = await prisma.playerBestiary.findMany({ where: { playerId }, select: { kills: true } });
    return {
      totalKills: mobs.reduce((sum, { kills }) => sum + kills, 0),
      totalUniqueMonsterKills: mobs.filter(({ kills }) => kills > 0).length,
    };
  }),
  source(['totalBestiaryCompleted'], async (playerId) => {
    const mobs = await prisma.playerBestiaryPrefix.groupBy({
      by: ['mobTemplateId'],
      where: { playerId },
      _count: { _all: true },
    });
    return { totalBestiaryCompleted: mobs.filter(({ _count }) => _count._all >= TOTAL_PREFIX_COUNT).length };
  }),
  source(['totalZonesDiscovered'], async (playerId) => ({
    totalZonesDiscovered: await prisma.playerZoneDiscovery.count({ where: { playerId } }),
  })),
  source(['totalZonesFullyExplored'], async (playerId) => {
    const explorations = await prisma.playerZoneExploration.findMany({
      where: { playerId },
      select: { turnsExplored: true, zone: { select: { turnsToExplore: true } } },
    });
    return {
      totalZonesFullyExplored: explorations.filter(({ turnsExplored, zone: { turnsToExplore } }) =>
        turnsToExplore !== null && turnsExplored >= turnsToExplore).length,
    };
  }),
  source(['totalRecipesLearned'], async (playerId) => ({
    totalRecipesLearned: await prisma.playerRecipe.count({ where: { playerId } }),
  })),
  source(['highestCharacterLevel'], async (playerId) => {
    const player = await prisma.player.findUnique({ where: { id: playerId }, select: { characterLevel: true } });
    return { highestCharacterLevel: player?.characterLevel ?? 1 };
  }),
  source(['highestSkillLevel'], async (playerId) => {
    const skill = await prisma.playerSkill.findFirst({
      where: { playerId },
      orderBy: { level: 'desc' },
      select: { level: true },
    });
    return { highestSkillLevel: skill?.level ?? 1 };
  }),
  source(['totalPvpWins', 'bestPvpWinStreak'], async (playerId) => {
    const rating = await prisma.pvpRating.findUnique({
      where: { playerId },
      select: { wins: true, bestWinStreak: true },
    });
    return { totalPvpWins: rating?.wins ?? 0, bestPvpWinStreak: rating?.bestWinStreak ?? 0 };
  }),
  source(['totalBossKills', 'totalBossDamage'], async (playerId) => {
    const [bosses] = await prisma.$queryRaw<{ kills: number; damage: number }[]>(Prisma.sql`
      SELECT
        COUNT(DISTINCT bp.encounter_id) FILTER (WHERE be.status = 'defeated')::int AS kills,
        COALESCE(SUM(bp.total_damage), 0)::int AS damage
      FROM boss_participants bp
      JOIN boss_encounters be ON be.id = bp.encounter_id
      WHERE bp.player_id = ${playerId}
    `);
    return { totalBossKills: bosses!.kills, totalBossDamage: bosses!.damage };
  }),
  source(['guildLevel', 'guildContractsCompleted', 'guildTurnsContributed', 'guildMemberCount'], resolveGuildStats),
  source(CROWN_GROUPS.map((group): CrownStatKey => `crowns_${group}`), resolveCrownStats),
];

interface GuildStatRow {
  guild_level: number;
  guild_contracts_completed: number;
  guild_turns_contributed: number;
  guild_member_count: number;
}

async function resolveGuildStats(playerId: string) {
  const [guild] = await prisma.$queryRaw<GuildStatRow[]>(Prisma.sql`
    SELECT
      COALESCE(g.level, 0)::int AS guild_level,
      COALESCE((
        SELECT COUNT(*)::int FROM guild_contracts gc
        WHERE gc.guild_id = gm.guild_id AND gc.status = 'completed'
      ), 0) AS guild_contracts_completed,
      COALESCE(gm.total_turns_contributed, 0)::int AS guild_turns_contributed,
      COALESCE((
        SELECT COUNT(*)::int FROM guild_members gm2
        WHERE gm2.guild_id = gm.guild_id
      ), 0) AS guild_member_count
    FROM guild_members gm
    JOIN guilds g ON g.id = gm.guild_id
    WHERE gm.player_id = ${playerId}
    LIMIT 1
  `);
  return {
    guildLevel: guild?.guild_level ?? 0,
    guildContractsCompleted: guild?.guild_contracts_completed ?? 0,
    guildTurnsContributed: guild?.guild_turns_contributed ?? 0,
    guildMemberCount: guild?.guild_member_count ?? 0,
  };
}

export async function resolveCrownStats(playerId: string): Promise<Record<CrownStatKey, number>> {
  const crowns = await prisma.playerCrown.findMany({
    where: { playerId },
    select: { category: true },
  });

  const counts = {} as Record<CrownStatKey, number>;
  for (const group of CROWN_GROUPS) {
    counts[`crowns_${group}`] = 0;
  }

  for (const crown of crowns) {
    const group = crownGroupForCategory(crown.category);
    if (group) counts[`crowns_${group}`]++;
  }

  return counts;
}

async function resolveFrom(playerId: string, sources: readonly Source[]): Promise<Partial<ResolvedStats>> {
  const parts = await Promise.all(sources.map(({ resolve }) => resolve(playerId)));
  return Object.assign({}, ...parts) as Partial<ResolvedStats>;
}

/** Resolve all stats (derived + counters) for a player in a single call. */
export async function resolveAllStats(playerId: string): Promise<ResolvedStats> {
  return await resolveFrom(playerId, SOURCES) as ResolvedStats;
}

/** Resolve a subset of stats by key. Only the tables that they come from are asked. */
export async function resolveStats(playerId: string, statKeys: string[]): Promise<Record<string, number>> {
  const isWanted = (key: string) => statKeys.includes(key);
  const resolved = await resolveFrom(playerId, SOURCES.filter(({ keys }) => keys.some(isWanted)));
  return Object.fromEntries(Object.entries(resolved).filter(([key]) => isWanted(key)));
}

/** Resolve total kills for a specific mob family (derived from bestiary + mob_family_members). */
export async function resolveFamilyKills(playerId: string, mobFamilyId: string): Promise<number> {
  const [members, mobs] = await Promise.all([
    prisma.mobFamilyMember.findMany({ where: { mobFamilyId }, select: { mobTemplateId: true } }),
    prisma.playerBestiary.findMany({ where: { playerId }, select: { mobTemplateId: true, kills: true } }),
  ]);
  const killsByMob = new Map(mobs.map(({ mobTemplateId, kills }) => [mobTemplateId, kills]));
  // A mob with several roles in the family counts once for each of them, as in resolveAllFamilyKills
  return members.reduce((sum, { mobTemplateId }) => sum + (killsByMob.get(mobTemplateId) ?? 0), 0);
}

/** Resolve family kills for all families a player has killed mobs in. */
export async function resolveAllFamilyKills(playerId: string): Promise<Map<string, number>> {
  const rows = await prisma.$queryRaw<{ mob_family_id: string; kills: number }[]>(Prisma.sql`
    SELECT mfm.mob_family_id, COALESCE(SUM(pb.kills)::int, 0) AS kills
    FROM player_bestiary pb
    JOIN mob_family_members mfm ON mfm.mob_template_id = pb.mob_template_id
    WHERE pb.player_id = ${playerId}
    GROUP BY mfm.mob_family_id
  `);
  return new Map(rows.map((r) => [r.mob_family_id, r.kills]));
}
