import { randomUUID } from 'crypto';
import type { Worker } from 'worker_threads';

export interface WorkerPoolMessage<TPayload> {
  id: string;
  payload: TPayload;
}

export interface WorkerPoolResult<TResponse> {
  id: string;
  ok: boolean;
  response?: TResponse;
  error?: {
    message: string;
    code?: string;
    statusCode?: number;
    stack?: string;
    expose?: boolean;
  };
}

export class WorkerPoolError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode = 503,
    public expose = false,
  ) {
    super(message);
    this.name = 'WorkerPoolError';
  }
}

interface WorkerLike<TPayload, TResponse> {
  postMessage(message: WorkerPoolMessage<TPayload>): void;
  on(event: 'message', listener: (message: WorkerPoolResult<TResponse>) => void): this;
  on(event: 'error', listener: (error: Error) => void): this;
  on(event: 'exit', listener: (code: number) => void): this;
  terminate(): Promise<number>;
}

interface WorkerPoolOptions<TPayload, TResponse> {
  name: string;
  size: number;
  /** A job mostly waits for the database, so a worker that runs only one at a time is mostly idle. */
  jobsPerWorker: number;
  /** Jobs with the same key never run at the same time. */
  keyOf: (payload: TPayload) => string;
  queueLimit: number;
  queueTimeoutMs: number;
  createWorker: () => Worker | WorkerLike<TPayload, TResponse>;
}

interface QueuedJob<TPayload, TResponse> {
  id: string;
  key: string;
  payload: TPayload;
  queueTimeout: ReturnType<typeof setTimeout> | null;
  resolve: (value: TResponse) => void;
  reject: (error: Error) => void;
}

interface WorkerSlot<TPayload, TResponse> {
  worker: WorkerLike<TPayload, TResponse>;
  jobs: Map<string, QueuedJob<TPayload, TResponse>>;
}

export class WorkerPool<TPayload, TResponse> {
  private readonly slots: Array<WorkerSlot<TPayload, TResponse>> = [];
  private readonly runningKeys = new Set<string>();
  private queue: Array<QueuedJob<TPayload, TResponse>> = [];
  private closing = false;

  constructor(private readonly options: WorkerPoolOptions<TPayload, TResponse>) {
    for (let index = 0; index < options.size; index += 1) {
      this.slots.push(this.createSlot());
    }
  }

  run(payload: TPayload): Promise<TResponse> {
    if (this.closing) {
      return Promise.reject(
        new WorkerPoolError(`${this.options.name} worker pool is closing`, 'WORKER_JOB_FAILED'),
      );
    }

    return new Promise<TResponse>((resolve, reject) => {
      const job: QueuedJob<TPayload, TResponse> = {
        id: randomUUID(),
        key: this.options.keyOf(payload),
        payload,
        resolve,
        reject,
        queueTimeout: null,
      };
      if (this.start(job)) return;

      if (this.queue.length >= this.options.queueLimit) {
        reject(new WorkerPoolError(`${this.options.name} worker queue is full`, 'WORKER_QUEUE_FULL'));
        return;
      }

      job.queueTimeout = setTimeout(() => {
        const index = this.queue.findIndex((queued) => queued.id === job.id);
        if (index === -1) return;

        this.queue.splice(index, 1);
        reject(new WorkerPoolError(`${this.options.name} worker queue timed out`, 'WORKER_QUEUE_TIMEOUT'));
      }, this.options.queueTimeoutMs);

      this.queue.push(job);
    });
  }

  async close(): Promise<void> {
    this.closing = true;
    for (const job of this.queue.splice(0)) {
      this.clearQueueTimeout(job);
      job.reject(new WorkerPoolError(`${this.options.name} worker pool closed`, 'WORKER_JOB_FAILED'));
    }
    for (const slot of this.slots) {
      this.failJobs(slot, new WorkerPoolError(`${this.options.name} worker pool closed`, 'WORKER_JOB_FAILED'));
    }
    await Promise.all(this.slots.map((slot) => slot.worker.terminate()));
  }

  private createSlot(): WorkerSlot<TPayload, TResponse> {
    const slot: WorkerSlot<TPayload, TResponse> = {
      worker: this.options.createWorker() as WorkerLike<TPayload, TResponse>,
      jobs: new Map(),
    };

    slot.worker.on('message', (message) => {
      const job = this.finish(slot, message.id);
      if (!job) return;

      if (message.ok) {
        job.resolve(message.response as TResponse);
      } else {
        job.reject(new WorkerPoolError(
          message.error?.message ?? `${this.options.name} worker job failed`,
          message.error?.code ?? 'WORKER_JOB_FAILED',
          message.error?.statusCode ?? 500,
          message.error?.expose ?? false,
        ));
      }
      this.drain();
    });

    const stopped = (reason: string) => {
      this.failJobs(slot, new WorkerPoolError(reason, 'WORKER_JOB_FAILED', 500));
      if (this.closing) return;

      this.replaceSlot(slot);
      this.drain();
    };
    slot.worker.on('error', (error) => stopped(error.message));
    slot.worker.on('exit', (code) => stopped(`${this.options.name} worker exited with code ${code}`));

    return slot;
  }

  private replaceSlot(slot: WorkerSlot<TPayload, TResponse>): void {
    const index = this.slots.indexOf(slot);
    if (index === -1) return;
    this.slots[index] = this.createSlot();
  }

  private finish(slot: WorkerSlot<TPayload, TResponse>, id: string): QueuedJob<TPayload, TResponse> | undefined {
    const job = slot.jobs.get(id);
    if (!job) return undefined;

    slot.jobs.delete(id);
    this.runningKeys.delete(job.key);
    return job;
  }

  private failJobs(slot: WorkerSlot<TPayload, TResponse>, error: WorkerPoolError): void {
    for (const id of [...slot.jobs.keys()]) this.finish(slot, id)?.reject(error);
  }

  private clearQueueTimeout(job: QueuedJob<TPayload, TResponse>): void {
    if (!job.queueTimeout) return;
    clearTimeout(job.queueTimeout);
    job.queueTimeout = null;
  }

  /** Gives the job to the worker with the fewest jobs. If it has to wait, the answer is false. */
  private start(job: QueuedJob<TPayload, TResponse>): boolean {
    if (this.runningKeys.has(job.key)) return false;

    const slot = this.slots.reduce<WorkerSlot<TPayload, TResponse> | undefined>(
      (best, next) => (best && best.jobs.size <= next.jobs.size ? best : next),
      undefined,
    );
    if (!slot || slot.jobs.size >= this.options.jobsPerWorker) return false;

    this.clearQueueTimeout(job);
    slot.jobs.set(job.id, job);
    this.runningKeys.add(job.key);
    try {
      slot.worker.postMessage({ id: job.id, payload: job.payload });
    } catch (error) {
      // The payload can't be copied, for example because it is nested too deeply.
      this.finish(slot, job.id)?.reject(error as Error);
    }
    return true;
  }

  private drain(): void {
    this.queue = this.queue.filter((job) => !this.start(job));
  }
}
