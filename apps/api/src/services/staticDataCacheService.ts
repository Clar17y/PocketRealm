import { prisma } from '@pocketrealm/database';
import { CACHE_TTL_CONSTANTS } from '@pocketrealm/shared';
import { redis } from '../redis';
import { atOnce } from '../utils/actionEffects';
import { getGameNumbers } from './gameNumbersService';

const TTL = CACHE_TTL_CONSTANTS.STATIC_DATA_TTL;
const TTL_MS = TTL * 1000;
const REDIS_TTL_FALLBACK_MS = Math.min(TTL_MS, 60_000);

interface StaticMemoryEntry {
  expiresAt: number;
  value: unknown;
}

const staticMemoryCache = new Map<string, StaticMemoryEntry>();
let staticMemoryRevision: number | undefined;

export function clearStaticMemoryCache(): void {
  staticMemoryCache.clear();
}

function getStaticCacheNamespace(): string {
  const databaseUrl = process.env.DATABASE_URL ?? process.env.DIRECT_DATABASE_URL ?? '';
  const fallback = 'default';

  if (!databaseUrl) return fallback;

  try {
    const dbName = new URL(databaseUrl).pathname.split('/').filter(Boolean).pop();
    if (!dbName) return fallback;
    return dbName.replace(/[^a-zA-Z0-9_-]/g, '_');
  } catch {
    return fallback;
  }
}

function getStaticCacheKey(key: string): string {
  return `static:${getStaticCacheNamespace()}:${key}`;
}

async function getRedisHitMemoryExpiresAt(key: string, now: number): Promise<number> {
  try {
    const remainingTtlSeconds = await redis.ttl(key);
    if (remainingTtlSeconds > 0) return now + remainingTtlSeconds * 1000;
    if (remainingTtlSeconds === -1) return now + TTL_MS;
    return now;
  } catch {
    return now + REDIS_TTL_FALLBACK_MS;
  }
}

/**
 * Cache-through helper for static data. Like cachedQuery but also keeps
 * a copy in process memory.
 *
 * A change of the tables in the database raises their revision, so a copy
 * from before the change is never used again.
 */
async function staticCachedQuery<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const { STATIC_DATA_REVISION: revision } = await getGameNumbers();
  if (revision !== staticMemoryRevision) {
    clearStaticMemoryCache();
    staticMemoryRevision = revision;
  }

  const namespacedKey = getStaticCacheKey(`${revision}:${key}`);
  const now = Date.now();
  const cachedInMemory = staticMemoryCache.get(namespacedKey);

  if (cachedInMemory && cachedInMemory.expiresAt > now) {
    return cachedInMemory.value as T;
  }

  if (cachedInMemory) {
    staticMemoryCache.delete(namespacedKey);
  }

  try {
    const cached = await redis.get(namespacedKey);
    if (cached !== null) {
      const parsed = JSON.parse(cached) as T;
      staticMemoryCache.set(namespacedKey, {
        expiresAt: await getRedisHitMemoryExpiresAt(namespacedKey, now),
        value: parsed,
      });
      return parsed;
    }
  } catch {
    // Redis unavailable — fall through
  }

  // An action keeps copies of these tables in memory, which can be older than this revision.
  const result = await atOnce(fetcher);
  staticMemoryCache.set(namespacedKey, {
    expiresAt: Date.now() + TTL_MS,
    value: result,
  });

  try {
    await redis.set(namespacedKey, JSON.stringify(result), 'EX', TTL);
  } catch {
    // Best-effort
  }

  return result;
}

// ---------------------------------------------------------------------------
// Zones
// ---------------------------------------------------------------------------

export function getCachedZones() {
  return staticCachedQuery('zones:all', () =>
    prisma.zone.findMany({
      orderBy: [{ isStarter: 'desc' }, { difficulty: 'asc' }, { name: 'asc' }],
    }),
  );
}

export function getCachedZoneConnections() {
  return staticCachedQuery('connections:all', () =>
    prisma.zoneConnection.findMany({
      select: { fromId: true, toId: true, explorationThreshold: true },
    }),
  );
}

// ---------------------------------------------------------------------------
// Mob Templates
// ---------------------------------------------------------------------------

export function getCachedMobTemplatesByZone(zoneId: string) {
  return staticCachedQuery(`mobs:zone:${zoneId}`, () =>
    prisma.mobTemplate.findMany({ where: { zoneId } }),
  );
}

export function getCachedBossMobTemplates() {
  return staticCachedQuery('mobs:boss', () =>
    prisma.mobTemplate.findMany({ where: { isBoss: true } }),
  );
}

export function getCachedExpeditionMobTemplates() {
  return staticCachedQuery('mobs:expedition', () =>
    prisma.mobTemplate.findMany({ where: { isExpeditionMob: true } }),
  );
}

// ---------------------------------------------------------------------------
// Resource Nodes
// ---------------------------------------------------------------------------

export function getCachedResourceNodesByZone(zoneId: string) {
  return staticCachedQuery(`resources:zone:${zoneId}`, () =>
    prisma.resourceNode.findMany({ where: { zoneId } }),
  );
}

// ---------------------------------------------------------------------------
// Zone Mob Families
// ---------------------------------------------------------------------------

export function getCachedZoneMobFamilies(zoneId: string) {
  return staticCachedQuery(`zonefamilies:${zoneId}`, () =>
    prisma.zoneMobFamily.findMany({
      where: { zoneId },
      include: {
        mobFamily: {
          include: {
            members: {
              include: {
                mobTemplate: {
                  select: { id: true, name: true, zoneId: true, explorationTier: true },
                },
              },
            },
          },
        },
      },
    }),
  );
}

// ---------------------------------------------------------------------------
// Crafting Recipes
// ---------------------------------------------------------------------------

export function getCachedCraftingRecipes() {
  return staticCachedQuery('recipes:all', () =>
    prisma.craftingRecipe.findMany({
      include: { resultTemplate: true, mobFamily: { select: { name: true, siteNounLarge: true } } },
      orderBy: [{ requiredLevel: 'asc' }],
    }),
  );
}
