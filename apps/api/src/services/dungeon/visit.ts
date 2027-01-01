import { prisma } from '@pocketrealm/database';
import {
  LEADERBOARD_CONSTANTS,
  type DungeonBonusId,
  type DungeonOverview,
  type DungeonPayout,
  type DungeonRunView,
} from '@pocketrealm/shared';
import { keepDungeonLootAfterDefeat, takeDungeonBonus } from '@pocketrealm/game-engine';
import { AppError } from '../../middleware/errorHandler';
import { assertCanAct } from '../../utils/routeHelpers';
import { isUniqueViolation } from '../../utils/safeUpsert';
import { getInventoryState } from '../inventoryService';
import { leaderboardUtcMondayFor, leaderboardWeekKeyFor } from '../leaderboardKeys';
import type { GrantedItemIds } from '../stateUpdateHelpers';
import { wearGear } from './fight';
import { getDungeonFloor } from './floors';
import { describeDungeonLoot, grantDungeonLootTx } from './loot';
import { getDungeonRanking } from './ranking';
import {
  endDungeonRunTx,
  findDungeonRun,
  getDungeonMaximums,
  requireDungeonRun,
  saveDungeonRunTx,
  viewDungeonRun,
  type DungeonRun,
} from './run';

/** This week's dungeon as a player sees it: their own run, and who has been deepest. */
export async function getDungeonOverview(playerId: string, seasonId: string | null): Promise<DungeonOverview> {
  const now = new Date();
  const week = leaderboardWeekKeyFor(now);
  const weekEndsAt = leaderboardUtcMondayFor(now).getTime() + LEADERBOARD_CONSTANTS.WEEK_SECONDS * 1000;
  const [run, ranking] = await Promise.all([findDungeonRun(playerId), getDungeonRanking(week, playerId, seasonId)]);
  return {
    week,
    weekEndsAt: new Date(weekEndsAt).toISOString(),
    run: run && await viewDungeonRun(run),
    ...ranking,
  };
}

/** Everybody comes in rested. What happens to their HP, stamina and mana in the dungeon stays there. */
export async function enterDungeon(playerId: string): Promise<DungeonRunView> {
  await assertCanAct(playerId);
  const [{ maxHp, maxStamina, maxMana }, { characterLevel }] = await Promise.all([
    getDungeonMaximums(playerId),
    prisma.player.findUniqueOrThrow({ where: { id: playerId }, select: { characterLevel: true } }),
  ]);
  try {
    await prisma.dungeonRun.create({
      data: {
        playerId,
        week: leaderboardWeekKeyFor(new Date()),
        level: characterLevel,
        hp: maxHp,
        stamina: maxStamina,
        mana: maxMana,
      },
    });
  } catch (err) {
    throw isUniqueViolation(err) ? new AppError(409, 'You are in the dungeon already', 'DUNGEON_RUN_EXISTS') : err;
  }
  return viewDungeonRun(await requireDungeonRun(playerId, 'ready'));
}

/** Takes one of the three bonuses after a floor, which opens the way to the next one. */
export async function chooseDungeonBonus(playerId: string, bonusId: DungeonBonusId): Promise<DungeonRunView> {
  const run = await requireDungeonRun(playerId, 'choosing');
  const { bonusOffer } = await getDungeonFloor(run.week, run.floor);
  if (!bonusOffer.includes(bonusId)) throw new AppError(400, 'This bonus is not on offer', 'BONUS_NOT_OFFERED');

  const next: DungeonRun = {
    ...run,
    ...takeDungeonBonus(run, await getDungeonMaximums(playerId), run.bonuses, bonusId),
    state: 'ready',
    floor: run.floor + 1,
    bonuses: [...run.bonuses, bonusId],
  };
  await prisma.$transaction((tx) => saveDungeonRunTx(tx, next));
  return viewDungeonRun(next);
}

/** Ends the run with all of its loot. Whoever runs away from a fight pays for it like after a defeat. */
export async function leaveDungeon(playerId: string): Promise<{ payout: DungeonPayout; items: GrantedItemIds }> {
  const run = await requireDungeonRun(playerId, 'ready', 'fighting', 'choosing');
  const loot = run.state === 'fighting' ? keepDungeonLootAfterDefeat(run.loot, run.bonuses) : run.loot;
  const { availableSlots } = await getInventoryState(playerId);
  const { pendingLootSessionId, newItemIds, updatedItemIds } = await prisma.$transaction(async (tx) => {
    await endDungeonRunTx(tx, run);
    return grantDungeonLootTx(tx, playerId, loot, availableSlots);
  });
  // Only the website where a fight began knows its hits. Whoever leaves on another one saves the gear.
  const wornItemIds = run.fight ? await wearGear(playerId, run.fight) : [];
  return {
    payout: { loot: await describeDungeonLoot(loot), pendingLootSessionId },
    items: { newItemIds, updatedItemIds: [...updatedItemIds, ...wornItemIds] },
  };
}
