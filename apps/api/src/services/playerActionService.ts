import { prisma, type MemoryPlan } from '@pocketrealm/database';
import { AppError } from '../middleware/errorHandler';
import { isInMemory, runAction } from '../utils/actionEffects';
import { hasPrismaErrorCode } from '../utils/prismaErrors';
import { findActiveExpeditionMembership } from './expeditionLockoutService';
import { getGameNumbers, readStaticDataRevision } from './gameNumbersService';
import { inBackpack } from './inventoryService';
import { turnBankChanged } from './turnBankService';

/** How often an action is tried if somebody else changes the same rows in the meantime. */
const MOST_ATTEMPTS = 3;

/** Everything that an action of this player may need, with or without a fight in it. */
function planFor(playerId: string, hasFights: boolean): MemoryPlan {
  const ofPlayer = { playerId };
  return {
    owner: ['player', playerId],
    own: {
      player: { id: playerId },
      account: { players: { some: { id: playerId } } },
      turnBank: ofPlayer,
      playerSkill: ofPlayer,
      playerEquipment: ofPlayer,
      // The stash can be large. Only the answer to a win counts it.
      item: hasFights ? { ownerId: playerId } : { ownerId: playerId, inStash: false },
      playerZoneDiscovery: ofPlayer,
      playerStats: ofPlayer,
      playerAchievement: ofPlayer,
      playerQuest: { playerId, status: 'active' },
      guildMember: ofPlayer,
      ...(hasFights && {
        skillPointAllocation: ofPlayer,
        combatTemplate: ofPlayer,
        combatTemplateSlot: { template: ofPlayer },
        combatTemplateSlotAim: { slot: { template: ofPlayer } },
        combatTemplateReaction: { template: ofPlayer },
        playerBuff: ofPlayer,
        shopItem: { buffs: { some: ofPlayer } },
        playerZoneExploration: ofPlayer,
        persistedMob: ofPlayer,
        playerBestiary: ofPlayer,
        playerBestiaryPrefix: ofPlayer,
        playerZoneEffect: ofPlayer,
        worldEvent: { status: 'active' },
      }),
    },
    shared: { guild: { members: { some: ofPlayer } } },
    closed: {
      playerEquipment: 'item',
      combatTemplateSlot: 'template',
      combatTemplateSlotAim: 'slot',
      combatTemplateReaction: 'template',
    },
    guarded: { item: inBackpack(playerId) },
    copies: {
      // Each of these tables needs a trigger that raises this number (see the migration `add_game_numbers`).
      version: readStaticDataRevision,
      tables: [
        'zone', 'zoneConnection', 'zoneMobFamily', 'mobFamily', 'mobFamilyMember', 'mobTemplate',
        'itemTemplate', 'dropTable', 'craftingRecipe', 'resourceNode',
      ],
    },
    questions: [() => findActiveExpeditionMembership(playerId), getGameNumbers],
  };
}

interface Options {
  /**
   * Most actions of this kind go without a fight, so at first they load nothing that only a fight needs. As soon as `work`
   * knows that there can be one, and before it decides anything by chance, it has to call `expectFights`. Then it starts
   * again with everything.
   */
  readonly fightsAreRare?: boolean;
}

/** The action needs the rows for fights after all. */
class FightsExpected extends Error {}

/**
 * Does everything that belongs to an action of a player in one go: loads the player's rows at once, lets `work` read and
 * change them in memory, and saves all changes at once. If somebody else has changed the same rows in the meantime, nothing
 * is saved and the work starts again. That is why it must not have any effect outside of these rows, except through
 * `afterCommit`, `announce` and `atOnce`, and has to wait for every change that it makes.
 *
 * Only the direct database client can do this. With Prisma the work runs step by step, and each step is saved at once.
 */
export async function inOneGo<T>(
  playerId: string,
  work: (expectFights: () => void) => Promise<T>,
  { fightsAreRare = false }: Options = {},
): Promise<T> {
  if (!prisma.$inMemory || isInMemory()) return work(() => undefined);
  return inLine(playerId, async () => {
    let hasFights = !fightsAreRare;
    let conflicts = 0;
    const expectFights = () => {
      if (!hasFights) throw new FightsExpected();
    };
    for (;;) {
      try {
        return await runAction(playerId, () => prisma.$inMemory!(planFor(playerId, hasFights), () => work(expectFights)));
      } catch (error) {
        if (error instanceof FightsExpected) hasFights = true;
        else if (!hasPrismaErrorCode(error, 'P2034')) throw error;
        else if (++conflicts === MOST_ATTEMPTS) throw stateChanged(error.meta?.modelName);
      }
    }
  });
}

/** Somebody else has changed a row of this table in the meantime. */
function stateChanged(table: string | undefined): AppError {
  if (table === 'TurnBank') return turnBankChanged();
  return new AppError(409, 'Player state changed; try again', 'PLAYER_STATE_CHANGED');
}

/** The last action of each player that isn't over yet. */
const lastActions = new Map<string, Promise<unknown>>();

/**
 * Actions of the same player change the same rows, so those in this thread wait for each other. If an action in another
 * thread comes in between, this one starts again.
 */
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
