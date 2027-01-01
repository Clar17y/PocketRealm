import { prisma, type Prisma } from '@pocketrealm/database';
import {
  makeEncounterMobId,
  type DungeonFightResult,
  type DungeonRunView,
  type EncounterRoundSnapshot,
  type QuestProgressUpdate,
} from '@pocketrealm/shared';
import {
  announceMoves,
  applyDungeonBonuses,
  keepDungeonLootAfterDefeat,
  restAfterDungeonFloor,
  withMoveByHand,
} from '@pocketrealm/game-engine';
import { AppError } from '../../middleware/errorHandler';
import { assertCanAct } from '../../utils/routeHelpers';
import { splitAndGrantXp } from '../combatOrchestrationService';
import { degradeEquippedDurabilityByHits } from '../durabilityService';
import {
  beginEncounterFight,
  buildParticipantForEncounterSite,
  countEncounterSiteHits,
  getEncounterFightOutcome,
  playEncounterRound,
  toInitialMobSnapshot,
  withRandomStart,
} from '../encounterSiteCombatCore';
import { trackEncounterSiteKillProgress } from '../encounterSiteProgressService';
import { getGameNumbers } from '../gameNumbersService';
import { getInventoryState } from '../inventoryService';
import { buildPotionPool, deductConsumedPotions } from '../potionService';
import type { GrantedItemIds } from '../stateUpdateHelpers';
import { spendPlayerTurnsTx, type SpendTurnsResult } from '../turnBankService';
import type { GrantXpResult } from '../xpService';
import { getDungeonFloor, loadDungeonMobs } from './floors';
import {
  addDungeonLoot,
  describeDungeonLoot,
  grantDungeonLootTx,
  rollDungeonFinds,
  type DungeonLoot,
} from './loot';
import { recordDungeonDepthTx } from './ranking';
import {
  endDungeonRunTx,
  requireDungeonRun,
  saveDungeonRunTx,
  viewDungeonRun,
  type DungeonFight,
  type DungeonRun,
} from './run';

export interface DungeonPlayer {
  playerId: string;
  username: string;
  seasonId: string | null;
}

export interface DungeonFightReport extends DungeonFightResult {
  turns: SpendTurnsResult | null;
  xpGrants: GrantXpResult[];
  questProgress: QuestProgressUpdate[];
  items: GrantedItemIds & { removedItemIds: string[] };
}

type FightOutcome = DungeonFightResult['outcome'];

/**
 * Begins the fight on the next floor, for a player who wants to choose their moves. It costs its turns now, so nobody
 * can leave a fight that looks bad and begin it again for nothing.
 */
export async function startDungeonFight(
  player: DungeonPlayer,
): Promise<{ run: DungeonRunView; turns: SpendTurnsResult }> {
  const run = await requireDungeonRun(player.playerId, 'ready');
  const fight = await prepareFight(run, player.username);
  const next: DungeonRun = { ...run, state: 'fighting', fight };
  const turns = await prisma.$transaction(async (tx) => {
    await saveDungeonRunTx(tx, next);
    return spendPlayerTurnsTx(tx, run.playerId, fight.turnCost);
  });
  return { run: await viewDungeonRun(next), turns };
}

/** Plays one round. With a move or a target of the player's own, the floor counts as fought by hand. */
export async function playDungeonRound(
  player: DungeonPlayer,
  { action, targetMobSlot }: { action?: string; targetMobSlot?: number },
): Promise<DungeonFightReport> {
  const run = await requireDungeonRun(player.playerId, 'fighting');
  const fight = requireFight(run);
  const { participant } = fight;
  if (action !== undefined && !Object.hasOwn(participant.actionDefinitions, action)) {
    throw new AppError(400, 'You do not know this move', 'UNKNOWN_ACTION');
  }

  fight.byHand ||= action !== undefined || targetMobSlot !== undefined;
  fight.participant = {
    ...(action === undefined ? participant : withMoveByHand(participant, action)),
    targetMobId: targetMobSlot === undefined ? null : makeEncounterMobId(targetMobSlot),
  };
  const round = playEncounterRound(fight, await getGameNumbers(), fight.attackSkill);
  fight.participant = { ...fight.participant, template: participant.template, targetMobId: null };
  return settleRounds(player, run, fight, [round], 0);
}

/** Lets the template play the next floor, or what is left of a fight that has begun. */
export async function finishDungeonFight(player: DungeonPlayer): Promise<DungeonFightReport> {
  const run = await requireDungeonRun(player.playerId, 'ready', 'fighting');
  const hasBegun = run.state === 'fighting';
  const fight = hasBegun ? requireFight(run) : await prepareFight(run, player.username);
  const numbers = await getGameNumbers();
  const rounds: EncounterRoundSnapshot[] = [];
  while (getEncounterFightOutcome(fight) === 'ongoing') {
    rounds.push(playEncounterRound(fight, numbers, fight.attackSkill));
  }
  return settleRounds(player, run, fight, rounds, hasBegun ? 0 : fight.turnCost);
}

function requireFight({ fight }: DungeonRun): DungeonFight {
  if (fight) return fight;
  throw new AppError(409, 'You are fighting on another website. Finish the fight there.', 'DUNGEON_FIGHT_ELSEWHERE');
}

async function prepareFight(run: DungeonRun, username: string): Promise<DungeonFight> {
  const { playerId, level, bonuses } = run;
  const [{ maxHp }, numbers, floor] = await Promise.all([
    assertCanAct(playerId),
    getGameNumbers(),
    getDungeonFloor(run.week, run.floor),
  ]);
  const [{ participant, attackSkill, guildXpBoost }, { mobs: mobsOfFloor, xpReward }] = await Promise.all([
    buildParticipantForEncounterSite(playerId, username, run.hp, maxHp, numbers),
    loadDungeonMobs(floor, level),
  ]);

  const mobs = mobsOfFloor.map(withRandomStart);
  const fighter = applyDungeonBonuses(participant, bonuses, level, run.floor);
  return {
    ...beginEncounterFight({
      ...fighter,
      hp: Math.min(run.hp, fighter.maxHp),
      stamina: Math.min(run.stamina, fighter.maxStamina),
      mana: Math.min(run.mana, fighter.maxMana),
      availablePotions: await buildPotionPool(playerId, fighter.maxHp),
    }, mobs),
    mobFamilyName: floor.mobFamilyName,
    initialMobs: toInitialMobSnapshot(mobs),
    telegraphs: announceMoves(mobs, 1, fighter),
    rounds: [],
    byHand: false,
    attackSkill,
    guildXpBoost,
    xpReward,
    turnCost: mobs.length * numbers['COMBAT_CONSTANTS.ENCOUNTER_TURN_COST'],
    maximums: { maxHp, maxStamina: participant.maxStamina, maxMana: participant.maxMana },
  };
}

/** Saves what these rounds have done, and what follows if they have decided the fight. */
async function settleRounds(
  { playerId, seasonId }: DungeonPlayer,
  run: DungeonRun,
  fight: DungeonFight,
  rounds: EncounterRoundSnapshot[],
  turnsToPay: number,
): Promise<DungeonFightReport> {
  fight.rounds.push(...rounds);
  const { initialMobs, telegraphs, byHand, xpReward } = fight;
  const { floor, level, bonuses } = run;
  const outcome = getEncounterFightOutcome(fight);
  const cleared = outcome === 'cleared';

  const found = cleared
    ? await rollDungeonFinds({ floor, level, roles: initialMobs.map(({ role }) => role), bonuses, byHand, seasonId })
    : [];
  const next = continueRun(run, fight, outcome, found);
  // Only the end of the run pays out its loot
  const backpack = next ? null : await getInventoryState(playerId);
  const kept = keepDungeonLootAfterDefeat(run.loot, bonuses);

  const { turns, potions, granted } = await prisma.$transaction(async (tx) => {
    await (next ? saveDungeonRunTx(tx, next) : endDungeonRunTx(tx, run));
    if (cleared) await recordDungeonDepthTx(tx, run.week, playerId, floor);
    if (outcome !== 'ongoing') await logFightTx(tx, run, fight, outcome, found);
    return {
      turns: turnsToPay > 0 ? await spendPlayerTurnsTx(tx, playerId, turnsToPay) : null,
      potions: await deductConsumedPotions(playerId, fight.potionsConsumed, tx),
      granted: backpack && await grantDungeonLootTx(tx, playerId, kept, backpack.availableSlots),
    };
  });

  const wornItemIds = outcome === 'ongoing' ? [] : await wearGear(playerId, fight);
  const { damageByScalingStat, resourceCostByScalingStat } = fight.xpContributions;
  return {
    outcome,
    floor,
    initialMobs,
    telegraphs,
    rounds,
    byHand,
    found: await describeDungeonLoot(found),
    payout: granted && { loot: await describeDungeonLoot(kept), pendingLootSessionId: granted.pendingLootSessionId },
    xpGrants: cleared
      ? await splitAndGrantXp(
        playerId, xpReward, fight.attackSkill, damageByScalingStat, resourceCostByScalingStat, fight.guildXpBoost,
      )
      : [],
    questProgress: cleared ? await trackEncounterSiteKillProgress(playerId, initialMobs) : [],
    run: next && await viewDungeonRun(next),
    turns,
    items: {
      newItemIds: granted?.newItemIds ?? [],
      updatedItemIds: [...(granted?.updatedItemIds ?? []), ...potions.partiallyConsumedIds, ...wornItemIds],
      removedItemIds: potions.fullyConsumedIds,
    },
  };
}

/** The run after these rounds. A defeat ends it. */
function continueRun(
  run: DungeonRun,
  fight: DungeonFight,
  outcome: FightOutcome,
  found: DungeonLoot,
): DungeonRun | null {
  const { hp, stamina, mana } = fight.participant;
  switch (outcome) {
    case 'ongoing':
      return {
        ...run,
        hp: Math.floor(hp),
        stamina: Math.floor(stamina),
        mana: Math.floor(mana),
        // The potions of these rounds are taken out of the backpack now
        fight: { ...fight, potionsConsumed: [] },
      };
    case 'cleared':
      return {
        ...run,
        ...restAfterDungeonFloor({ hp, stamina, mana }, fight.maximums, run.bonuses),
        state: 'choosing',
        loot: addDungeonLoot(run.loot, found),
        fight: null,
      };
    case 'defeated':
      return null;
  }
}

/** What a fight that is over does to the gear. Returns the items that have suffered. */
export async function wearGear(playerId: string, { rounds }: DungeonFight): Promise<string[]> {
  const { playerHitsLanded, mobHitsLanded } = countEncounterSiteHits(rounds.map(({ log }) => log));
  const losses = await degradeEquippedDurabilityByHits(playerId, playerHitsLanded, mobHitsLanded);
  return losses.map(({ itemId }) => itemId);
}

async function logFightTx(
  tx: Prisma.TransactionClient,
  run: DungeonRun,
  fight: DungeonFight,
  outcome: FightOutcome,
  found: DungeonLoot,
): Promise<void> {
  await tx.activityLog.create({
    data: {
      playerId: run.playerId,
      activityType: 'combat',
      turnsSpent: fight.turnCost,
      result: {
        source: 'dungeon_floor',
        siteName: DUNGEON_NAME,
        zoneName: DUNGEON_NAME,
        mobFamilyName: fight.mobFamilyName,
        room: run.floor,
        outcome,
        mode: fight.byHand ? 'manual' : 'auto',
        roundsResolved: fight.round,
        rounds: fight.rounds,
        initialMobs: fight.initialMobs,
        rewards: { xp: outcome === 'cleared' ? fight.xpReward : 0, loot: found },
      } as unknown as Prisma.InputJsonObject,
    },
  });
}

/** Stands in the history of fights where other fights have their place */
const DUNGEON_NAME = 'Endless Dungeon';
