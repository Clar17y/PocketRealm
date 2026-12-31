import { readFileSync } from 'fs';
import os from 'os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getActivityWorkerConfig } from './activityWorkerConfig';

vi.mock('fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('fs')>();
  return { ...fs, readFileSync: vi.fn(fs.readFileSync) };
});

const OLD_ENV = process.env;

describe('getActivityWorkerConfig', () => {
  afterEach(() => {
    process.env = OLD_ENV;
    vi.restoreAllMocks();
  });

  it('disables workers in test when mode is auto', () => {
    process.env = { ...OLD_ENV, NODE_ENV: 'test', ACTIVITY_WORKER_MODE: 'auto' };

    expect(getActivityWorkerConfig()).toMatchObject({
      enabled: false,
      mode: 'auto',
    });
  });

  it('enables workers when mode is always and clamps count and queue', () => {
    process.env = {
      ...OLD_ENV,
      NODE_ENV: 'test',
      ACTIVITY_WORKER_MODE: 'always',
      ACTIVITY_WORKER_COUNT: '99',
      ACTIVITY_WORKER_QUEUE_LIMIT: '0',
    };

    const config = getActivityWorkerConfig();

    expect(config.enabled).toBe(true);
    expect(config.workerCount).toBeGreaterThanOrEqual(1);
    expect(config.workerCount).toBeLessThanOrEqual(8);
    expect(config.queueLimit).toBe(1);
  });

  it('accepts the old exploration worker env names as fallbacks', () => {
    process.env = {
      ...OLD_ENV,
      NODE_ENV: 'production',
      EXPLORATION_WORKER_MODE: 'always',
      EXPLORATION_WORKER_COUNT: '2',
      EXPLORATION_WORKER_QUEUE_LIMIT: '3',
    };

    expect(getActivityWorkerConfig()).toMatchObject({
      enabled: true,
      workerCount: 2,
      queueLimit: 3,
    });
  });

  it.each([
    ['50000 100000\n', 1],
    ['250000 100000\n', 1],
    ['300000 100000\n', 2],
    ['max 100000\n', 4],
    [undefined, 4],
  ])('starts workers for the processors that the container may use (%j)', (limit, workerCount) => {
    vi.spyOn(os, 'availableParallelism').mockReturnValue(16);
    vi.mocked(readFileSync).mockImplementation(() => {
      if (limit === undefined) throw new Error('ENOENT');
      return limit;
    });

    expect(getActivityWorkerConfig({ NODE_ENV: 'production' }).workerCount).toBe(workerCount);
    expect(readFileSync).toHaveBeenCalledWith('/sys/fs/cgroup/cpu.max', 'utf8');
  });
});
