import { resolveRaidRound } from '@pocketrealm/game-engine';
import type {
  ExpeditionMobState,
  ExpeditionRoomDefinition,
  ExpeditionRoundLog,
  GameNumbers,
  PotionConsumed,
  RaidParticipant,
  RaidThreatEntry,
} from '@pocketrealm/shared';

interface RaidFight {
  room: ExpeditionRoomDefinition;
  /** Everybody who still stands. */
  participants: RaidParticipant[];
  threatTable: RaidThreatEntry[];
  /** The last round that was fought in this room. */
  roundNumber: number;
  summonPool: ExpeditionMobState[];
  numbers: GameNumbers;
}

/** A member after the last round, with what happened in all rounds together. */
interface RaidFighterAfter extends RaidParticipant {
  damageDealt: number;
  healingDone: number;
  potionsConsumed: PotionConsumed[];
}

interface RaidFightResult {
  /** Only those that still stand. */
  mobs: ExpeditionMobState[];
  /** All that stood at the beginning or were summoned on the way, each as it was then. */
  mobsMet: ExpeditionMobState[];
  fighters: RaidFighterAfter[];
  threatTable: RaidThreatEntry[];
  roundNumber: number;
  roundLogs: ExpeditionRoundLog[];
}

/** Fights in a raid room until one side has fallen, but at most this many rounds. */
export function fightRaidRounds(fight: RaidFight, maxRounds: number): RaidFightResult {
  const { room, numbers, summonPool } = fight;
  const fighters: RaidFighterAfter[] = fight.participants.map((participant) => ({
    ...participant,
    availablePotions: [...participant.availablePotions],
    damageDealt: 0,
    healingDone: 0,
    potionsConsumed: [],
  }));
  const roundLogs: ExpeditionRoundLog[] = [];
  const lastRound = fight.roundNumber + maxRounds;
  let mobs = room.mobs.filter((mob) => mob.hp > 0);
  const mobsMet = [...mobs];
  let { threatTable, roundNumber } = fight;

  while (roundNumber < lastRound && mobs.length > 0) {
    const standing = fighters.filter((fighter) => fighter.hp > 0);
    if (standing.length === 0) break;
    roundNumber++;

    const result = resolveRaidRound({
      mobs,
      participants: standing,
      threatTable,
      roundNumber,
      numbers,
      environmentalDotPercent: room.environmentalDotPercent,
      summonPool: summonPool.map((mob) => ({ ...mob, activeEffects: [] })),
    });

    for (const after of result.participantResults) {
      const fighter = fighters.find(({ playerId }) => playerId === after.playerId);
      if (!fighter) continue;

      fighter.hp = after.hpAfter;
      fighter.stamina = after.staminaAfter;
      fighter.mana = after.manaAfter;
      fighter.templateRound = after.templateRoundAfter;
      fighter.activeEffects = after.activeEffectsAfter;
      fighter.damageDealt += after.damageDealt;
      fighter.healingDone += after.healingDone;
      fighter.potionsConsumed.push(...after.potionsConsumed);
      for (const { templateId } of after.potionsConsumed) {
        const index = fighter.availablePotions.findIndex((potion) => potion.templateId === templateId);
        if (index >= 0) fighter.availablePotions.splice(index, 1);
      }
    }

    mobs = result.mobsAfter.filter((mob) => mob.hp > 0);
    mobsMet.push(...mobs.filter(({ id }) => mobsMet.every((met) => met.id !== id)));
    threatTable = result.threatTableAfter;
    roundLogs.push({ ...result.roundLog, roomIndex: room.roomIndex });
    if (result.roomCleared || result.allPlayersDead) break;
  }

  return { mobs, mobsMet, fighters, threatTable, roundNumber, roundLogs };
}

/** The rooms after a fight in one of them. Mobs that are gone stay in it with 0 hp, and summoned ones join it. */
export function updateRoomMobs(
  rooms: ExpeditionRoomDefinition[],
  roomIndex: number,
  mobsAfter: ExpeditionMobState[],
): ExpeditionRoomDefinition[] {
  return rooms.map((room, index) => {
    if (index !== roomIndex) return room;

    const known = new Set(room.mobs.map((mob) => mob.id));
    const mobs = room.mobs.map((mob) => {
      const after = mobsAfter.find(({ id }) => id === mob.id);
      return after
        ? { ...mob, hp: after.hp, activeEffects: after.activeEffects, actionTemplate: after.actionTemplate }
        : { ...mob, hp: 0 };
    });
    return { ...room, mobs: [...mobs, ...mobsAfter.filter((mob) => !known.has(mob.id))] };
  });
}
