import { prisma, type MemoryPlan } from '@pocketrealm/database';
import { AppError } from '../middleware/errorHandler';
import { isInMemory, runAction } from '../utils/actionEffects';
import { findActiveExpeditionMembership } from './expeditionLockoutService';
import { getGameNumbers } from './gameNumbersService';
import { turnBankChanged } from './turnBankService';

/** How often an action is tried if somebody else changes the same rows in the meantime. */
const MOST_ATTEMPTS = 3;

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
  if (!prisma.$inMemory || isInMemory()) return work();
  return inLine(playerId, async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await runAction(playerId, () => prisma.$inMemory!(planFor(playerId), work));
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
