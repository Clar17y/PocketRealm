import {
  makeEncounterMobId,
  parseEncounterMobSlot,
  type EncounterMobSnapshot,
  type MobTelegraphEntry,
} from '@pocketrealm/shared';
import { playOutEncounterFight, type RoundSnapshot } from './encounterSiteCombatCore';
import { prepareSiteFight, settleSiteFight, type SiteFightEnd } from './encounterSiteFight';
import { deleteCombatSession, findOpenSiteFight, isCombatSessionUnavailable } from './encounterSiteManualCombat';
import { getGameNumbers } from './gameNumbersService';

// Re-export for route handler convenience
export { parseEncounterMobSlot, makeEncounterMobId };

// Re-exports from encounterSiteCombatCore so existing importers don't break
export {
  isSiteUnavailable,
  resolveEncounterRoomCombat,
  computeDefeatedMobXp,
  accumulateEncounterSiteXpContribution,
  createEncounterSiteXpContributions,
} from './encounterSiteCombatCore';
export type {
  RoundSnapshot,
  EncounterRoomCombatResult,
  EncounterSiteXpContributions,
  FleeResult,
} from './encounterSiteCombatCore';

// Re-exports from encounterSiteManualCombat so existing importers don't break
export {
  deleteCombatSession as clearManualCombatSession,
  isManualCombatSessionPersistenceError,
  startManualEncounterRoom,
  resolveManualEncounterRound,
} from './encounterSiteManualCombat';
export type { ManualRoundResult, SiteFightView } from './encounterSiteManualCombat';

/** A whole fight, and what its end means for the player */
export interface AutoResolveEncounterResult extends SiteFightEnd {
  rounds: RoundSnapshot[];
  /** What the monsters announced for the first round */
  telegraphs: MobTelegraphEntry[];
  initialMobs: EncounterMobSnapshot[];
  byHand: boolean;
}

/** Lets the template play the next room of a site, or what is left of a fight that is open there. */
export async function autoResolveEncounterRoom(
  playerId: string,
  siteId: string,
  username: string,
): Promise<AutoResolveEncounterResult> {
  const numbers = await getGameNumbers();
  const openFight = await findOpenSiteFight(playerId, siteId).catch((err) => {
    // While Redis is away nobody knows of an open fight, and the room begins again
    if (isCombatSessionUnavailable(err)) return null;
    throw err;
  });
  const prepared = openFight ? { fight: openFight } : await prepareSiteFight(playerId, siteId, username, numbers);
  if ('end' in prepared) return { ...prepared.end, rounds: [], telegraphs: [], initialMobs: [], byHand: false };

  const { fight } = prepared;
  fight.rounds.push(...playOutEncounterFight(fight, numbers, fight.attackSkill));
  await deleteCombatSession(playerId, siteId);
  const { rounds, telegraphs, initialMobs, byHand } = fight;
  return { ...await settleSiteFight(playerId, fight), rounds, telegraphs, initialMobs, byHand };
}
