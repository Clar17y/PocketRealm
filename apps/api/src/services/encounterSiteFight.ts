import { randomUUID } from 'crypto';
import { prisma, type Prisma } from '@pocketrealm/database';
import { announceMoves } from '@pocketrealm/game-engine';
import {
  makeEncounterMobId,
  type EncounterMobSlot,
  type GameNumbers,
  type QuestProgressUpdate,
  type RoomStrategyEntry,
} from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { assertCanAct, assertInZone } from '../utils/routeHelpers';
import { isUniqueViolation } from '../utils/safeUpsert';
import { grantEncounterSiteChestRewardsTx } from './chestService';
import {
  applyEncounterSiteDecayAndPersist,
  applyEncounterSiteDecayInMemory,
  getNextUnfinishedRoom,
  parseEncounterSiteMobs,
  serializeEncounterSiteMobs,
} from './combat/helpers';
import { splitAndGrantXp } from './combatOrchestrationService';
import { degradeEquippedDurabilityByHits } from './durabilityService';
import {
  advanceToFirstAliveRoom,
  beginEncounterFight,
  buildParticipantForEncounterSite,
  computeDefeatedMobXp,
  countAutoResolvedRooms,
  countDefeatedPromotedEncounterRoles,
  countEncounterSiteHits,
  getEncounterFightOutcome,
  handleDecayedSiteClearance,
  handleEncounterDefeat,
  loadRoomMobsAsRaidState,
  lockFoughtRoom,
  markEncounterRoomMobsDefeated,
  siteUnavailable,
  storeEncounterChestOverflow,
  toInitialMobSnapshot,
  type EncounterSiteChestRewards,
  type FleeResult,
  type RoomFight,
} from './encounterSiteCombatCore';
import { trackEncounterSiteKillProgress } from './encounterSiteProgressService';
import { getHpState } from './hpService';
import { getInventoryState } from './inventoryService';
import { deductConsumedPotions } from './potionService';
import { setAllResources } from './resourceService';
import { spendPlayerTurnsTx } from './turnBankService';
import type { GrantXpResult } from './xpService';

/** A fight in a room of an encounter site, as it stands between two rounds. Can be kept as JSON. */
export interface SiteFight extends RoomFight {
  /** Becomes the id of its activity log, so a fight can't be saved twice. */
  fightId: string;
  siteId: string;
  siteName: string;
  zoneId: string;
  zoneName: string;
  mobFamilyId: string;
  mobFamilyName: string;
  currentRoom: number;
  totalRooms: number;
  /** The monsters of the room as the site has them */
  roomMobSlots: EncounterMobSlot[];
  mobXpByEncounterMobId: Record<string, number>;
}

/** What the end of a fight means for the player */
export interface SiteFightEnd {
  outcome: 'cleared' | 'defeated' | 'site_cleared';
  completionRewards: EncounterSiteChestRewards | null;
  pendingLootSessionId: string | null;
  xpGrants: GrantXpResult[];
  questProgress: QuestProgressUpdate[];
  durabilityDamagedItemIds: string[];
  fleeResult: FleeResult | null;
  respawnedTo: { townId: string; townName: string } | null;
}

/** The fight in the next room of a site. If nobody is left there, the site ends here and pays its chest. */
export async function prepareSiteFight(
  playerId: string,
  siteId: string,
  username: string,
  numbers: GameNumbers,
): Promise<{ fight: SiteFight } | { end: SiteFightEnd }> {
  const site = await prisma.encounterSite.findFirst({
    where: { id: siteId, playerId },
    include: {
      mobFamily: { select: { name: true } },
      zone: { select: { name: true } },
    },
  });
  if (!site) throw new AppError(404, 'Encounter site not found', 'NOT_FOUND');

  const hpState = await assertCanAct(playerId);
  if (hpState.currentHp <= 0) {
    throw new AppError(400, 'Cannot fight with 0 HP. Rest to recover health.', 'NO_HP');
  }
  await assertInZone(playerId, site.zoneId);

  const decayed = await applyEncounterSiteDecayAndPersist({
    id: site.id,
    playerId: site.playerId,
    discoveredAt: site.discoveredAt,
    mobs: site.mobs,
  }, new Date());
  if (!decayed) throw new AppError(410, 'Encounter site has decayed', 'SITE_DECAYED');

  // Decay may have emptied the current room
  const room = await advanceToFirstAliveRoom(
    { id: site.id, currentRoom: site.currentRoom },
    decayed.mobs,
    site.totalRooms || new Set(decayed.mobs.map(m => m.room)).size || 1,
  );
  if (!room) {
    return {
      end: {
        outcome: 'site_cleared',
        ...await handleDecayedSiteClearance(playerId, siteId, site.currentRoom),
        xpGrants: [],
        questProgress: [],
        durabilityDamagedItemIds: [],
        fleeResult: null,
        respawnedTo: null,
      },
    };
  }

  const { currentRoom, roomMobs } = room;
  const { mobs, mobXpByEncounterMobId } = await loadRoomMobsAsRaidState(
    playerId,
    roomMobs,
    site.zoneId,
    site.mobFamilyId,
    site.mobFamily.name,
  );
  if (mobs.length === 0) throw new AppError(410, 'No valid mobs in encounter room', 'SITE_DECAYED');

  const { participant, attackSkill, guildXpBoost } = await buildParticipantForEncounterSite(
    playerId,
    username,
    hpState.currentHp,
    hpState.maxHp,
    numbers,
  );

  return {
    fight: {
      ...beginEncounterFight(participant, mobs),
      fightId: randomUUID(),
      siteId,
      siteName: site.name,
      zoneId: site.zoneId,
      zoneName: site.zone.name,
      mobFamilyId: site.mobFamilyId,
      mobFamilyName: site.mobFamily.name,
      currentRoom,
      totalRooms: site.totalRooms,
      roomMobSlots: roomMobs,
      mobXpByEncounterMobId,
      initialMobs: toInitialMobSnapshot(mobs),
      telegraphs: announceMoves(mobs, 1, participant),
      rounds: [],
      byHand: false,
      attackSkill,
      guildXpBoost,
      turnCost: roomMobs.length * numbers['COMBAT_CONSTANTS.ENCOUNTER_TURN_COST'],
    },
  };
}

/** Saves a fight that is over, with its price and everything that it has earned the player. */
export async function settleSiteFight(playerId: string, fight: SiteFight): Promise<SiteFightEnd> {
  const { siteId, currentRoom, participant, xpContributions } = fight;
  const isCleared = getEncounterFightOutcome(fight) === 'cleared';
  const fallenMobIds = new Set(fight.mobs.filter(({ hp }) => hp <= 0).map(({ id }) => id));
  const { availableSlots } = await getInventoryState(playerId);

  const { completionRewards, siteCleared, xpAwarded, newlyDefeatedMobs } = await prisma.$transaction(async (tx) => {
    const site = await lockFoughtRoom(tx, playerId, siteId, currentRoom);
    const decayed = applyEncounterSiteDecayInMemory(parseEncounterSiteMobs(site.mobs), site.discoveredAt, new Date());
    const mobs = decayed.mobs.map(m => ({ ...m }));

    await spendPlayerTurnsTx(tx, playerId, fight.turnCost);

    // Who has fallen stays down, also if the player has lost
    const newlyDefeatedMobs = markEncounterRoomMobsDefeated(
      mobs,
      currentRoom,
      fight.roomMobSlots.map(({ slot }) => slot).filter(slot => fallenMobIds.has(makeEncounterMobId(slot))),
    );
    // A room whose monsters were gone before the fight has ended pays nothing
    const isPaid = isCleared && newlyDefeatedMobs.length > 0;
    const xpAwarded = isPaid
      ? computeDefeatedMobXp(
          new Set(newlyDefeatedMobs.map(({ slot }) => makeEncounterMobId(slot))),
          newlyDefeatedMobs,
          fight.mobXpByEncounterMobId,
        )
      : 0;

    const mode = fight.byHand ? 'manual' : 'auto';
    const roomStrategy: RoomStrategyEntry[] = [
      ...site.roomStrategy,
      { room: currentRoom, mode, bonusEligible: !fight.byHand },
    ];
    const nextRoom = isPaid ? getNextUnfinishedRoom(mobs, currentRoom + 1) : currentRoom;
    const siteCleared = nextRoom === null;
    let completionRewards: EncounterSiteChestRewards | null = null;
    if (siteCleared) {
      completionRewards = await grantEncounterSiteChestRewardsTx(tx, {
        playerId,
        mobFamilyId: site.mobFamilyId,
        totalRooms: site.totalRooms,
        autoResolvedBonusRooms: countAutoResolvedRooms(roomStrategy),
        zoneId: site.zoneId,
        defeatedPromotedRoleCounts: countDefeatedPromotedEncounterRoles(mobs),
        availableSlots,
      });
      await tx.encounterSite.deleteMany({ where: { id: siteId, playerId } });
    } else {
      await tx.encounterSite.update({
        where: { id: siteId },
        data: {
          mobs: serializeEncounterSiteMobs(mobs),
          currentRoom: nextRoom,
          ...(isPaid ? { roomStrategy: roomStrategy as unknown as Prisma.InputJsonArray } : {}),
        },
      });
    }

    await deductConsumedPotions(playerId, fight.potionsConsumed, tx);

    try {
      await tx.activityLog.create({
        data: {
          id: fight.fightId,
          playerId,
          activityType: 'combat',
          turnsSpent: fight.turnCost,
          result: {
            source: 'encounter_site_room',
            siteId,
            siteName: fight.siteName,
            mobFamilyName: fight.mobFamilyName,
            mobFamilyId: fight.mobFamilyId,
            zoneId: fight.zoneId,
            zoneName: fight.zoneName,
            room: currentRoom,
            totalRooms: fight.totalRooms,
            outcome: isCleared ? 'cleared' : 'defeated',
            mode,
            roundsResolved: fight.round,
            rounds: fight.rounds,
            initialMobs: fight.initialMobs,
            siteCleared,
            chestReward: completionRewards,
            rewards: { xp: xpAwarded },
          } as unknown as Prisma.InputJsonObject,
        },
      });
    } catch (err) {
      // The log is there already, so another request has saved this fight
      throw isUniqueViolation(err) ? siteUnavailable() : err;
    }

    return { completionRewards, siteCleared, xpAwarded, newlyDefeatedMobs };
  });

  await setAllResources(playerId, participant.hp, participant.stamina, participant.mana);

  const { playerHitsLanded, mobHitsLanded } = countEncounterSiteHits(fight.rounds.map(({ log }) => log));
  const durabilityLost = await degradeEquippedDurabilityByHits(playerId, playerHitsLanded, mobHitsLanded);

  return {
    outcome: siteCleared ? 'site_cleared' : isCleared ? 'cleared' : 'defeated',
    completionRewards,
    pendingLootSessionId: await storeEncounterChestOverflow(playerId, completionRewards),
    durabilityDamagedItemIds: durabilityLost.map(({ itemId }) => itemId),
    xpGrants: xpAwarded > 0
      ? await splitAndGrantXp(
          playerId,
          xpAwarded,
          fight.attackSkill,
          xpContributions.damageByScalingStat,
          xpContributions.resourceCostByScalingStat,
          fight.guildXpBoost,
        )
      : [],
    questProgress: isCleared ? await trackEncounterSiteKillProgress(playerId, newlyDefeatedMobs) : [],
    ...(isCleared
      ? { fleeResult: null, respawnedTo: null }
      : await handleEncounterDefeat(playerId, (await getHpState(playerId)).maxHp)),
  };
}
