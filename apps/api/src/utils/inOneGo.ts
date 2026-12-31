import { AsyncLocalStorage } from 'node:async_hooks';
import { prisma, type MemoryPlan } from '@pocketrealm/database';
import { logger } from '../logger';
import { AppError } from '../middleware/errorHandler';
import { findActiveExpeditionMembership } from '../services/expeditionLockoutService';
import { getGameNumbers } from '../services/gameNumbersService';
import { turnBankChanged } from '../services/turnBankService';

/** How often an action is tried if somebody else changes the same rows in the meantime. */
const MOST_ATTEMPTS = 3;

type Effect = () => unknown;

interface Action {
  /** What waits until the changes are saved. */
  readonly effects: Effect[];
  /** The values that wait together for one effect. */
  readonly collected: Map<string, unknown[]>;
  /** The messages that are sent when the changes are saved, in this order. */
  readonly messages: Effect[];
  /** Work that goes on after the end of the action doesn't belong to it any more. */
  isOpen: boolean;
}

const current = new AsyncLocalStorage<Action | undefined>();

/** Everything that an action of this player may need. */
function planFor(playerId: string): MemoryPlan {
  const ofPlayer = { playerId };
  return {
    own: {
      player: { id: playerId },
      account: { players: { some: { id: playerId } } },
      turnBank: ofPlayer,
      playerSkill: ofPlayer,
      skillPointAllocation: ofPlayer,
      combatTemplate: ofPlayer,
      combatTemplateSlot: { template: ofPlayer },
      playerEquipment: ofPlayer,
      item: { ownerId: playerId },
      playerBuff: ofPlayer,
      shopItem: { buffs: { some: ofPlayer } },
      playerZoneDiscovery: ofPlayer,
      playerZoneExploration: ofPlayer,
      persistedMob: ofPlayer,
      playerBestiary: ofPlayer,
      playerBestiaryPrefix: ofPlayer,
      playerStats: ofPlayer,
      playerAchievement: ofPlayer,
      playerQuest: { playerId, status: 'active' },
      guildMember: ofPlayer,
      worldEvent: { status: 'active' },
    },
    shared: { guild: { members: { some: ofPlayer } } },
    closed: { playerEquipment: 'item', combatTemplateSlot: 'template' },
    copies: {
      // Each of these tables needs a trigger that raises this number (see the migration `add_game_numbers`).
      version: async () => (await getGameNumbers()).STATIC_DATA_REVISION,
      tables: [
        'zone', 'zoneConnection', 'zoneMobFamily', 'mobFamily', 'mobFamilyMember', 'mobTemplate',
        'itemTemplate', 'dropTable', 'craftingRecipe', 'resourceNode',
      ],
    },
    questions: [() => findActiveExpeditionMembership(playerId)],
  };
}

/**
 * Does everything that belongs to an action of a player in one go: loads the player's rows at once, lets `work` read and
 * change them in memory, and saves all changes at once. If somebody else has changed the same rows in the meantime, nothing
 * is saved and the work starts again. That is why it must not have any effect outside of these rows, except through
 * `afterCommit`, `announce` and `atOnce`, and has to wait for every change that it makes.
 *
 * Only the direct database client can do this. With Prisma the work runs step by step, and each step is saved at once.
 */
export async function inOneGo<T>(playerId: string, work: () => Promise<T>): Promise<T> {
  if (!prisma.$inMemory || current.getStore()) return work();
  return inLine(playerId, async () => {
    for (let attempt = 1; ; attempt++) {
      const action: Action = { effects: [], collected: new Map(), messages: [], isOpen: true };
      try {
        const result = await current.run(action, () => prisma.$inMemory!(planFor(playerId), work));
        action.isOpen = false;
        void sendInOrder(action.messages, playerId);
        await Promise.all(action.effects.map((effect) => happen(effect, playerId)));
        return result;
      } catch (error) {
        if (!isConflict(error)) throw error;
        if (attempt === MOST_ATTEMPTS) throw stateChanged(error);
      }
    }
  });
}

/** Somebody else has changed a row of this table in the meantime. */
interface Conflict extends Error {
  readonly meta?: { readonly modelName?: string };
}

function isConflict(error: unknown): error is Conflict {
  return error instanceof Error && 'code' in error && error.code === 'P2034';
}

function stateChanged({ meta }: Conflict): AppError {
  if (meta?.modelName === 'TurnBank') return turnBankChanged();
  return new AppError(409, 'Player state changed; try again', 'PLAYER_STATE_CHANGED');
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

/** The last action of each player that isn't over yet. */
const lastActions = new Map<string, Promise<unknown>>();

/** Actions of the same player wait for each other, because they change the same rows. */
async function inLine<T>(playerId: string, act: () => Promise<T>): Promise<T> {
  const before = lastActions.get(playerId);
  const action = before ? before.then(act, act) : act();
  lastActions.set(playerId, action);
  try {
    return await action;
  } finally {
    if (lastActions.get(playerId) === action) lastActions.delete(playerId);
  }
}

/** Whether the rows of the player are in memory. Then nobody else can change them under the action's hands. */
export function isInMemory(): boolean {
  return current.getStore()?.isOpen ?? false;
}

/**
 * For what can't be taken back, such as a change of a cache or of rows that aren't in memory. It happens when the changes of
 * the current action are saved, and not at all if they aren't. Outside of an action it happens now.
 */
export async function afterCommit(effect: Effect): Promise<void> {
  const action = current.getStore();
  if (action?.isOpen) action.effects.push(effect);
  else await effect();
}

/** Like `afterCommit`, but the effect happens only once, with the values of all calls with the same key. */
export async function togetherAfterCommit<T>(key: string, value: T, effect: (values: readonly T[]) => unknown): Promise<void> {
  const action = current.getStore();
  if (!action?.isOpen) {
    await effect([value]);
    return;
  }
  const waiting = action.collected.get(key) as T[] | undefined;
  if (waiting) {
    waiting.push(value);
    return;
  }
  const values = [value];
  action.collected.set(key, values);
  action.effects.push(() => effect(values));
}

/** For messages to players. Like `afterCommit`, but the action doesn't wait for them, and they are sent one after the other. */
export async function announce(message: Effect): Promise<void> {
  const action = current.getStore();
  if (action?.isOpen) action.messages.push(message);
  else await message();
}

/**
 * For a part of an action that others see at once, whatever becomes of the rest, for example a new world event. It must not
 * touch the rows that the action changes.
 */
export function atOnce<T>(work: () => Promise<T>): Promise<T> {
  return current.run(undefined, () => (prisma.$atOnce ? prisma.$atOnce(work) : work()));
}
