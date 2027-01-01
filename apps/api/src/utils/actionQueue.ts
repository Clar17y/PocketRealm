import { AppError } from '../middleware/errorHandler';

/** Running and waiting actions of one account. More are refused at once. */
export const MAX_QUEUED_ACTIONS = 20;
export const MAX_WAIT_MS = 10_000;
/** Then the next action may start, so that one that never ends does not lock its account. */
export const MAX_RUN_MS = 60_000;

interface ActionQueue {
  length: number;
  /** Resolves when the newest action and all before it are over. */
  tail: Promise<void>;
}

const queues = new Map<string, ActionQueue>();

function tooBusy(): AppError {
  return new AppError(503, 'Your last action is still running. Try again in a moment.', 'ACTION_BUSY');
}

function waitInTime(turn: Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(tooBusy()), MAX_WAIT_MS);
    void turn.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * Runs the actions of one account one after another, in the order in which they came.
 *
 * Most actions read, decide and then save. Two requests of the same moment would both decide
 * on what was there before, so an item could be sold twice or a reward paid twice.
 * This only knows the requests of its own process. Use `rowLocks` for what several players change.
 */
export async function runInTurn<T>(accountId: string, action: () => Promise<T>): Promise<T> {
  const running = queues.get(accountId);
  if (running && running.length >= MAX_QUEUED_ACTIONS) throw tooBusy();

  let finish!: () => void;
  const own = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const queue = running ?? { length: 0, tail: Promise.resolve() };
  const before = queue.tail;
  queue.length += 1;
  // Also waits for those before, because an action that gives up ends earlier than they do.
  queue.tail = before.then(() => own);
  queues.set(accountId, queue);

  let limit: NodeJS.Timeout | undefined;
  try {
    if (running) await waitInTime(before);
    limit = setTimeout(finish, MAX_RUN_MS);
    return await action();
  } finally {
    clearTimeout(limit);
    finish();
    queue.length -= 1;
    if (queue.length === 0) queues.delete(accountId);
  }
}
