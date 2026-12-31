import { describe, expect, it } from 'vitest';
import { WorkerPool } from './workerPool';

class FakeWorker {
  private listeners = new Map<string, Array<(value: unknown) => void>>();

  postMessage(message: { id: string; payload: unknown }): void {
    queueMicrotask(() => {
      this.emit('message', { id: message.id, ok: true, response: message.payload });
    });
  }

  on(event: string, listener: (value: unknown) => void): this {
    const listeners = this.listeners.get(event) ?? [];
    listeners.push(listener);
    this.listeners.set(event, listeners);
    return this;
  }

  terminate(): Promise<number> {
    return Promise.resolve(0);
  }

  private emit(event: string, value: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(value);
  }
}

class HangingWorker {
  on(): this {
    return this;
  }

  postMessage(): void {}

  terminate(): Promise<number> {
    return Promise.resolve(0);
  }
}

interface PlayerJob {
  player: string;
  name: string;
}

class ManualWorker {
  readonly started: string[] = [];
  private readonly ids = new Map<string, string>();
  private readonly listeners = new Map<string, (value: unknown) => void>();

  postMessage(message: { id: string; payload: PlayerJob }): void {
    if (message.payload.name.endsWith('!')) throw new RangeError('nested too deeply');
    this.started.push(message.payload.name);
    this.ids.set(message.payload.name, message.id);
  }

  on(event: string, listener: (value: unknown) => void): this {
    this.listeners.set(event, listener);
    return this;
  }

  answer(name: string): void {
    this.listeners.get('message')?.({ id: this.ids.get(name), ok: true, response: name });
  }

  crash(): void {
    this.listeners.get('error')?.(new Error('out of memory'));
  }

  exit(): void {
    this.listeners.get('exit')?.(1);
  }

  terminate(): Promise<number> {
    return Promise.resolve(0);
  }
}

function manualPool(size: number, queueLimit = 10, queueTimeoutMs = 500) {
  const workers: ManualWorker[] = [];
  const pool = new WorkerPool<PlayerJob, string>({
    name: 'test',
    size,
    jobsPerWorker: 2,
    keyOf: ({ player }) => player,
    queueLimit,
    queueTimeoutMs,
    createWorker: () => {
      const worker = new ManualWorker();
      workers.push(worker);
      return worker as never;
    },
  });
  const run = (name: string) => {
    const result = pool.run({ player: name[0]!, name });
    result.catch(() => {});
    return result;
  };
  return { pool, workers, run };
}

describe('WorkerPool', () => {
  it('runs submitted jobs and resolves their responses', async () => {
    const pool = new WorkerPool<{ value: number }, { value: number }>({
      name: 'test',
      size: 1,
      jobsPerWorker: 1,
      keyOf: ({ value }) => String(value),
      queueLimit: 2,
      queueTimeoutMs: 500,
      createWorker: () => new FakeWorker() as never,
    });

    await expect(pool.run({ value: 1 })).resolves.toEqual({ value: 1 });
    await pool.close();
  });

  it('rejects immediately when the queue is full', async () => {
    const pool = new WorkerPool<{ value: number }, { value: number }>({
      name: 'test',
      size: 0,
      jobsPerWorker: 1,
      keyOf: ({ value }) => String(value),
      queueLimit: 1,
      queueTimeoutMs: 10,
      createWorker: () => new FakeWorker() as never,
    });

    const first = pool.run({ value: 1 });
    await expect(pool.run({ value: 2 })).rejects.toMatchObject({ code: 'WORKER_QUEUE_FULL' });
    await expect(first).rejects.toMatchObject({ code: 'WORKER_QUEUE_TIMEOUT' });
    await pool.close();
  });

  it('rejects in-flight jobs when the pool closes', async () => {
    const pool = new WorkerPool<{ value: number }, { value: number }>({
      name: 'test',
      size: 1,
      jobsPerWorker: 1,
      keyOf: ({ value }) => String(value),
      queueLimit: 1,
      queueTimeoutMs: 500,
      createWorker: () => new HangingWorker() as never,
    });

    const job = pool.run({ value: 1 }).catch((err: unknown) => err);
    await pool.close();

    const result = await Promise.race([
      job,
      new Promise((resolve) => setTimeout(() => resolve('pending'), 0)),
    ]);
    expect(result).toMatchObject({ code: 'WORKER_JOB_FAILED' });
  });

  it('gives each worker several jobs at once, the one with the fewest first', async () => {
    const { pool, workers, run } = manualPool(2);
    const results = ['a', 'b', 'c', 'd', 'e'].map(run);

    expect(workers.map((worker) => worker.started)).toEqual([['a', 'c'], ['b', 'd']]);

    workers[1]!.answer('d');
    await expect(results[3]).resolves.toBe('d');
    expect(workers[1]!.started).toEqual(['b', 'd', 'e']);
    await pool.close();
  });

  it('runs jobs with the same key one after another and lets others pass', async () => {
    const { pool, workers, run } = manualPool(1);
    const results = ['a1', 'a2', 'a3', 'b1'].map(run);

    expect(workers[0]!.started).toEqual(['a1', 'b1']);

    workers[0]!.answer('a1');
    await expect(results[0]).resolves.toBe('a1');
    workers[0]!.answer('a2');
    await expect(results[1]).resolves.toBe('a2');
    expect(workers[0]!.started).toEqual(['a1', 'b1', 'a2', 'a3']);
    await pool.close();
  });

  it('starts a job behind one that has to wait longer, which still times out', async () => {
    const { pool, workers, run } = manualPool(1, 10, 20);
    const results = ['a1', 'b1', 'a2', 'c1'].map(run);

    workers[0]!.answer('b1');
    expect(workers[0]!.started).toEqual(['a1', 'b1', 'c1']);
    await expect(results[2]).rejects.toMatchObject({ code: 'WORKER_QUEUE_TIMEOUT' });

    workers[0]!.answer('a1');
    expect(workers[0]!.started).toEqual(['a1', 'b1', 'c1']);
    await pool.close();
  });

  it('rejects a job that cannot be copied to a worker and goes on with the others', async () => {
    const { pool, workers, run } = manualPool(1);
    await expect(run('a1!')).rejects.toThrow('nested too deeply');

    const results = ['a2', 'b1', 'a3!', 'a4'].map(run);
    expect(workers[0]!.started).toEqual(['a2', 'b1']);

    workers[0]!.answer('a2');
    await expect(results[2]).rejects.toThrow('nested too deeply');
    expect(workers[0]!.started).toEqual(['a2', 'b1', 'a4']);
    await pool.close();
  });

  it('counts jobs that wait for their key towards the queue limit', async () => {
    const { pool, run } = manualPool(1, 1);
    const [, waiting, refused] = ['a1', 'a2', 'a3'].map(run);

    await expect(refused).rejects.toMatchObject({ code: 'WORKER_QUEUE_FULL' });
    await expect(waiting).rejects.toMatchObject({ code: 'WORKER_QUEUE_TIMEOUT' });
    await pool.close();
  });

  it.each([
    ['crash', 'out of memory'],
    ['exit', 'test worker exited with code 1'],
  ] as const)('rejects all jobs of a worker after its %s and goes on with one new worker', async (end, message) => {
    const { pool, workers, run } = manualPool(1);
    const results = ['a1', 'b1', 'a2'].map(run);

    workers[0]![end]();
    await expect(results[0]).rejects.toMatchObject({ code: 'WORKER_JOB_FAILED', message });
    await expect(results[1]).rejects.toMatchObject({ code: 'WORKER_JOB_FAILED', message });
    expect(workers[1]!.started).toEqual(['a2']);

    workers[0]!.exit();
    expect(workers).toHaveLength(2);
    workers[1]!.answer('a2');
    await expect(results[2]).resolves.toBe('a2');
    await pool.close();
  });

  it('rejects running and waiting jobs when it closes, and starts no new worker', async () => {
    const { pool, workers, run } = manualPool(1);
    const results = ['a1', 'a2'].map(run);

    await pool.close();
    workers[0]!.exit();
    await expect(results[0]).rejects.toMatchObject({ code: 'WORKER_JOB_FAILED', message: 'test worker pool closed' });
    await expect(results[1]).rejects.toMatchObject({ code: 'WORKER_JOB_FAILED', message: 'test worker pool closed' });
    expect(workers).toHaveLength(1);
  });
});
