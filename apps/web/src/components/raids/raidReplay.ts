import { BOSS_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/bossTemplateDefinitions';
import { EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import type {
  CompanionRaidData,
  CompanionRaidFight,
  ExpeditionMobInfo,
  ExpeditionRoundLog,
} from '@pocketrealm/shared';
import { changeOf, RAID_ROUND_MS } from '@/components/combat/beatTiming';
import { beatOfRound, type StageMove } from '@/components/combat/fightStageUtils';

/** A room that is fought in one go takes about so long, so each round of a longer fight is faster. */
const ROOM_MS = 20_000;
const SLOWEST_PACE = 0.7;
const FASTEST_PACE = 0.45;

/** How fast the rounds of a fight are played. A single one takes its time. */
export function paceOf(rounds: number): number {
  if (rounds === 1) return 1;
  return Math.max(FASTEST_PACE, Math.min(SLOWEST_PACE, ROOM_MS / (rounds * RAID_ROUND_MS)));
}

/** What a round leaves of somebody's health. All of it is in the log, except how much a monster heals itself. */
function healthAfter(moves: StageMove[], id: string, hp: number, maxHp: number): number {
  return moves.reduce((current, move) => {
    const ownHeal = move.by === id ? BOSS_ACTION_DEFINITIONS[move.actionId ?? '']?.healPercent ?? 0 : 0;
    return Math.max(0, Math.min(maxHp, current + changeOf(move, id) + Math.floor(ownHeal * maxHp)));
  }, hp);
}

/** The monsters that act or are hit in a round and are not known yet: a boss has called them in the round before. */
function findSummoned(log: ExpeditionRoundLog | undefined, known: ExpeditionMobInfo[], themeId: string): ExpeditionMobInfo[] {
  const names = new Map<string, string>();
  for (const attack of log?.phases.playerAttacks ?? []) {
    if (attack.entryType === 'exhausted' || attack.entryType === 'defensive') continue;
    for (const { targetMobId, targetMobName } of [attack, ...attack.splashCascade ?? []]) {
      if (targetMobId && targetMobName) names.set(targetMobId, targetMobName);
    }
  }
  for (const { mobId, mobName } of log?.phases.mobActions ?? []) names.set(mobId, mobName);

  const theme = EXPEDITION_THEMES_BY_ID.get(themeId);
  return [...names].flatMap(([id, name]) => {
    const definition = [theme?.regularAdd, theme?.casterAdd].find((add) => add?.name === name);
    if (!definition || known.some((mob) => mob.id === id)) return [];
    return [{ id, name, prefix: null, hp: definition.hp, maxHp: definition.hp, activeEffects: [] }];
  });
}

/**
 * The raid after each round of a fight, with the monsters that fell in it. The server only tells how the raid goes
 * on: after a decided fight, that is already the next room, or the same one with everybody at full strength.
 */
export function replayFight(before: CompanionRaidData, { raid: after, outcome }: Omit<CompanionRaidFight, 'tokensAwarded'>): CompanionRaidData[] {
  if (outcome === 'undecided') {
    const known = before.mobs.map((mob) => after.mobs.find(({ id }) => id === mob.id) ?? { ...mob, hp: 0 });
    const summoned = after.mobs.filter(({ id }) => known.every((mob) => mob.id !== id));
    return [{ ...after, mobs: [...known, ...summoned] }];
  }

  let { mobs, party } = before;
  const logs = after.roundLogs.filter(({ round }) => round > before.roundNumber);
  return logs.map((log, index) => {
    const { moves } = beatOfRound(log, (id) => id);
    const isWon = outcome === 'cleared' && index === logs.length - 1;
    mobs = mobs.filter(({ hp }) => hp > 0).map((mob) => (
      { ...mob, hp: isWon ? 0 : healthAfter(moves, mob.id, mob.hp, mob.maxHp), activeEffects: [] }
    ));
    mobs = [...mobs, ...findSummoned(logs[index + 1], mobs, before.themeId)];
    party = party.map((member) => {
      const currentHp = healthAfter(moves, member.playerId, member.currentHp, member.maxHp);
      return { ...member, currentHp, isKnockedOut: currentHp === 0, activeEffects: [] };
    });
    return {
      ...before,
      roundNumber: log.round,
      roundLogs: after.roundLogs.filter(({ round }) => round <= log.round),
      mobs,
      party,
    };
  });
}
