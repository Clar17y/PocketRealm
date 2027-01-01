import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../redis', () => ({
  redis: { get: vi.fn(), set: vi.fn() },
}));

import '../__test__/setup';
import { redis } from '../redis';
import { runAction } from '../utils/actionEffects';
import { cachedQuery } from './cacheService';

const ask = () => cachedQuery('guild:modifiers:p1', async () => 'from the rows', 90);

describe('cachedQuery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks the cache first and fills it if it has no answer', async () => {
    vi.mocked(redis.get).mockResolvedValueOnce('"from the cache"').mockResolvedValueOnce(null);

    expect([await ask(), await ask()]).toEqual(['from the cache', 'from the rows']);
    expect(vi.mocked(redis.set).mock.calls).toEqual([['guild:modifiers:p1', '"from the rows"', 'EX', 90]]);
  });

  it('leaves the cache alone while an action has its rows in memory', async () => {
    vi.mocked(redis.get).mockResolvedValue('"from the cache"');

    expect(await runAction('p1', ask)).toBe('from the rows');
    expect(redis.get).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });
});
