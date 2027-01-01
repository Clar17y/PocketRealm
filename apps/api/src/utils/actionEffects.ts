import { AsyncLocalStorage } from 'node:async_hooks';
import { prisma } from '@pocketrealm/database';
import { logger } from '../logger';

type Effect = () => unknown;

interface Action {
  /** What waits until the changes are saved. */
  readonly effects: Effect[];
  /** What waits until all of these are over, too. */
  readonly lastEffects: Effect[];
  /** The values that wait together for one effect. */
  readonly collected: Map<string, unknown[]>;
  /** The messages that are sent when the changes are saved, in this order. */
  readonly messages: Effect[];
  state: 'open' | 'saved' | 'failed';
}

const current = new AsyncLocalStorage<Action | undefined>();

/**
 * Runs an action of a player that keeps its rows in memory and saves all changes at its end. What it leaves to `afterCommit`,
 * `togetherAfterCommit` and `announce` happens then, or not at all if it fails.
 */
export async function runAction<T>(playerId: string, act: () => Promise<T>): Promise<T> {
  const action: Action = { effects: [], lastEffects: [], collected: new Map(), messages: [], state: 'open' };
  const result = await current.run(action, act).catch((error: unknown) => {
    action.state = 'failed';
    throw error;
  });
  action.state = 'saved';
  void sendInOrder(action.messages, playerId);
  for (const effects of [action.effects, action.lastEffects]) {
    await Promise.all(effects.map((effect) => happen(effect, playerId)));
  }
  return result;
}

/** The action is saved, whatever becomes of its effects. */
async function happen(effect: Effect, playerId: string): Promise<void> {
  try {
    await effect();
  } catch (error) {
    logger.error({ err: error, playerId }, 'An effect of a saved action failed');
  }
}

async function sendInOrder(messages: readonly Effect[], playerId: string): Promise<void> {
  for (const message of messages) await happen(message, playerId);
}

/**
 * The action that decides about an effect. Work that goes on after the end of a saved action doesn't belong to it any more.
 * But if the action has failed, its late effects must not happen either.
 */
function decidingAction(): Action | undefined {
  const action = current.getStore();
  return action?.state === 'saved' ? undefined : action;
}

/** Whether the rows of the player are in memory. Then nobody else can change them under the action's hands. */
export function isInMemory(): boolean {
  return current.getStore()?.state === 'open';
}

/**
 * For what can't be taken back, such as a change of a cache or of rows that aren't in memory. It happens when the changes of
 * the current action are saved, and not at all if they aren't. Outside of an action it happens now. What `isLast` comes after
 * everything else, right before the answer.
 */
export async function afterCommit(effect: Effect, isLast = false): Promise<void> {
  const action = decidingAction();
  if (action) (isLast ? action.lastEffects : action.effects).push(effect);
  else await effect();
}

/** Like `afterCommit`, but the effect happens only once, with the values of all calls with the same key. */
export async function togetherAfterCommit<T>(key: string, value: T, effect: (values: readonly T[]) => unknown): Promise<void> {
  const collected = decidingAction()?.collected;
  const waiting = collected?.get(key) as T[] | undefined;
  if (waiting) {
    waiting.push(value);
    return;
  }
  const values = [value];
  collected?.set(key, values);
  await afterCommit(() => effect(values));
}

/** For messages to players. Like `afterCommit`, but the action doesn't wait for them, and they are sent one after the other. */
export async function announce(message: Effect): Promise<void> {
  const action = decidingAction();
  if (action) action.messages.push(message);
  else await message();
}

/**
 * For a part of an action that others see at once, whatever becomes of the rest, for example a new world event. It must not
 * touch the rows that the action changes.
 */
export function atOnce<T>(work: () => Promise<T>): Promise<T> {
  return current.run(undefined, () => (prisma.$atOnce ? prisma.$atOnce(work) : work()));
}
