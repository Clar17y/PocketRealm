import { redis } from '../redis';
import { isInMemory, togetherAfterCommit } from '../utils/actionEffects';

/** An action that has its rows in memory asks them instead of the cache, because they are newer. It caches nothing either. */
export async function cachedQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlSeconds: number,
): Promise<T> {
  if (isInMemory()) return fetcher();

  try {
    const cached = await redis.get(key);
    if (cached !== null) return JSON.parse(cached) as T;
  } catch {
    // Redis unavailable — fall through to fetcher
  }

  const result = await fetcher();

  try {
    await redis.set(key, JSON.stringify(result), 'EX', ttlSeconds);
  } catch {
    // Best-effort cache write
  }

  return result;
}

/**
 * Invalidate one or more cache keys. An action that has its rows in memory
 * does it by itself after its changes are saved.
 *
 * IMPORTANT: Never call this inside a Prisma transaction. If the transaction
 * rolls back after invalidation the DB change is reverted but the cache
 * remains stale (or prematurely evicted). Always invalidate AFTER the
 * transaction has committed successfully.
 */
export async function invalidateCache(...keys: string[]): Promise<void> {
  await togetherAfterCommit('invalidateCache', keys, async (calls) => {
    try {
      await redis.del(...new Set(calls.flat()));
    } catch {
      // Best-effort invalidation
    }
  });
}
