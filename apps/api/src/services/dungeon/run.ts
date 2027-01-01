import { Prisma, prisma } from '@pocketrealm/database';
import type {
  DungeonBonusId,
  DungeonFightView,
  DungeonFloorView,
  DungeonRunState,
  DungeonRunView,
  EncounterMobSnapshot,
  EncounterRoundSnapshot,
  MobTelegraphEntry,
  RaidParticipant,
} from '@pocketrealm/shared';
import {
  getDungeonMaxHp,
  getNextTemplateAction,
  isDungeonBonusId,
  type DungeonMaximums,
} from '@pocketrealm/game-engine';
import { AppError } from '../../middleware/errorHandler';
import { lockPlayers } from '../../utils/rowLocks';
import { fetchFreshTemplateData } from '../combatOrchestrationService';
import type { AttackSkill } from '../combatStatsService';
import { toInitialMobSnapshot, type EncounterFight } from '../encounterSiteCombatCore';
import { getGameNumbers } from '../gameNumbersService';
import { getHpState } from '../hpService';
import { buildPotionPool } from '../potionService';
import { getResourceState } from '../resourceService';
import { getDungeonFloor, loadDungeonMobs } from './floors';
import { describeDungeonLoot, type DungeonLoot } from './loot';

/**
 * Every server keeps a fight in a form of its own. So a fight goes on where it began. It can wait there through updates:
 * if this server can no longer play the fights of an older version, their form needs a new name.
 */
const FIGHT_FORM = 'typescript';

/** What a player can change between two rounds. So it is not kept with a fight, but read again for each of them. */
type Moves = Pick<RaidParticipant, 'template' | 'actionDefinitions' | 'availablePotions'>;

/** A fight by hand between two rounds */
export interface DungeonFight extends EncounterFight {
  mobFamilyName: string;
  initialMobs: EncounterMobSnapshot[];
  /** Attacks announced for the first round */
  telegraphs: MobTelegraphEntry[];
  rounds: EncounterRoundSnapshot[];
  byHand: boolean;
  attackSkill: AttackSkill;
  guildXpBoost: number;
  xpReward: number;
  turnCost: number;
  /** The player's own, without the bonuses of the dungeon */
  maximums: DungeonMaximums;
}

type StoredFight = Omit<DungeonFight, 'participant'> & {
  server: string;
  participant: Omit<RaidParticipant, keyof Moves>;
  /** What that of the last round does. As text, because the database changes the order of keys. */
  template: string;
};

export interface DungeonRun {
  /** Tells a run from the player's next one, which goes through the same steps */
  id: number;
  playerId: string;
  week: string;
  level: number;
  /** The one that comes next or is being fought. While the player is choosing, the one they have just cleared. */
  floor: number;
  state: DungeonRunState;
  hp: number;
  stamina: number;
  mana: number;
  bonuses: DungeonBonusId[];
  loot: DungeonLoot;
  /** Missing in the state `fighting` if the fight runs on another server. */
  fight: DungeonFight | null;
  /** Goes up with every change, so that two requests can't both make the same one */
  step: number;
}

const runHasChanged = () => new AppError(409, 'Your run has moved on. Take another look at it.', 'DUNGEON_CHANGED');

export async function findDungeonRun(playerId: string): Promise<DungeonRun | null> {
  const row = await prisma.dungeonRun.findUnique({ where: { playerId } });
  return row && {
    ...row,
    state: row.state as DungeonRunState,
    bonuses: (row.bonuses as unknown[]).filter(isDungeonBonusId),
    loot: row.loot as unknown as DungeonLoot,
    fight: await resumeFight(playerId, row.fight as unknown as StoredFight | null),
  };
}

async function resumeFight(playerId: string, stored: StoredFight | null): Promise<DungeonFight | null> {
  if (stored?.server !== FIGHT_FORM) return null;
  const { participant } = stored;
  const [{ playerTemplate, actionDefinitions }, availablePotions] = await Promise.all([
    fetchFreshTemplateData(playerId, participant.maxHp),
    buildPotionPool(playerId, participant.maxHp),
  ]);
  // Another template in the middle of a fight is a decision of the player's own.
  const isAnother = stored.round > 0 && toTemplateText(playerTemplate) !== stored.template;
  return {
    ...stored,
    byHand: stored.byHand || isAnother,
    participant: { ...participant, template: playerTemplate, actionDefinitions, availablePotions },
  };
}

function storeFight({ participant, ...fight }: DungeonFight): StoredFight {
  const { template, actionDefinitions: _actions, availablePotions: _potions, ...fighter } = participant;
  return { ...fight, server: FIGHT_FORM, participant: fighter, template: toTemplateText(template) };
}

/** Whoever saves a template again without a change gets new ids for its parts, and still plays the same one. */
function toTemplateText(template: RaidParticipant['template']): string {
  return JSON.stringify(template, (key, value: unknown) => (key === 'id' ? undefined : value));
}

/** The player's run, if it is in one of these states. */
export async function requireDungeonRun(playerId: string, ...states: DungeonRunState[]): Promise<DungeonRun> {
  const run = await findDungeonRun(playerId);
  if (!run) throw new AppError(404, 'You are not in the dungeon', 'NO_DUNGEON_RUN');
  if (!states.includes(run.state)) throw runHasChanged();
  return run;
}

/** Saves a run at its next step, or refuses if another request has been faster. Holds the player from here on. */
export async function saveDungeonRunTx(
  tx: Prisma.TransactionClient,
  { id, playerId, step, loot, fight, ...run }: DungeonRun,
): Promise<void> {
  await lockPlayers(tx, playerId);
  const { count } = await tx.dungeonRun.updateMany({
    where: { id, step },
    data: {
      ...run,
      step: step + 1,
      loot: loot as unknown as Prisma.InputJsonArray,
      fight: fight ? (storeFight(fight) as unknown as Prisma.InputJsonObject) : Prisma.DbNull,
    },
  });
  if (count === 0) throw runHasChanged();
}

/** Ends a run, or refuses if another request has been faster. Holds the player from here on. */
export async function endDungeonRunTx(tx: Prisma.TransactionClient, { id, playerId, step }: DungeonRun): Promise<void> {
  await lockPlayers(tx, playerId);
  const { count } = await tx.dungeonRun.deleteMany({ where: { id, step } });
  if (count === 0) throw runHasChanged();
}

export async function getDungeonMaximums(playerId: string): Promise<DungeonMaximums> {
  const [{ maxHp }, { stamina, mana }] = await Promise.all([getHpState(playerId), getResourceState(playerId)]);
  return { maxHp, maxStamina: stamina.max, maxMana: mana.max };
}

export async function viewDungeonRun(run: DungeonRun): Promise<DungeonRunView> {
  const { fight } = run;
  const depth = run.state === 'choosing' ? run.floor : run.floor - 1;
  const [maximums, nextFloor, clearedFloor, loot] = await Promise.all([
    fight?.maximums ?? getDungeonMaximums(run.playerId),
    viewFloor(run, depth + 1),
    run.state === 'choosing' ? getDungeonFloor(run.week, depth) : null,
    describeDungeonLoot(run.loot),
  ]);
  const { maxStamina, maxMana } = maximums;
  const maxHp = getDungeonMaxHp(maximums.maxHp, run.bonuses);

  return {
    week: run.week,
    level: run.level,
    state: run.state,
    depth,
    player: {
      hp: Math.min(run.hp, maxHp),
      maxHp,
      stamina: Math.min(run.stamina, maxStamina),
      maxStamina,
      mana: Math.min(run.mana, maxMana),
      maxMana,
    },
    bonuses: run.bonuses,
    bonusOffer: clearedFloor?.bonusOffer ?? [],
    loot,
    nextFloor,
    fight: fight && {
      telegraphs: fight.telegraphs,
      rounds: fight.rounds,
      byHand: fight.byHand,
      nextAction: getNextTemplateAction(fight.participant, fight.mobs, fight.round + 1),
      potions: countPotions(fight.participant),
    },
  };
}

function countPotions({ availablePotions }: RaidParticipant): DungeonFightView['potions'] {
  const counts: DungeonFightView['potions'] = {};
  for (const { potionType } of availablePotions) counts[potionType] = (counts[potionType] ?? 0) + 1;
  return counts;
}

async function viewFloor({ week, level }: DungeonRun, floor: number): Promise<DungeonFloorView> {
  const plan = await getDungeonFloor(week, floor);
  const [{ mobs }, numbers] = await Promise.all([loadDungeonMobs(plan, level), getGameNumbers()]);
  return {
    floor,
    mobFamilyName: plan.mobFamilyName,
    mobs: toInitialMobSnapshot(mobs),
    turnCost: mobs.length * numbers['COMBAT_CONSTANTS.ENCOUNTER_TURN_COST'],
  };
}
