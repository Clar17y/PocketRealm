import {
  DUNGEON_BONUSES,
  DUNGEON_CONSTANTS,
  type DungeonBonusId,
  type DungeonBonusKind,
  type DungeonMobSlot,
  type EncounterMobRole,
  normalizeEncounterMobRole,
} from '@pocketrealm/shared';
import { rollMobPrefix } from '../combat/mobPrefixes';

export interface DungeonFamily {
  id: string;
  members: readonly { mobTemplateId: string; role: string }[];
}

export interface DungeonFloorPlan {
  mobFamilyId: string;
  mobs: DungeonMobSlot[];
  bonusOffer: DungeonBonusId[];
}

const BONUS_KINDS: readonly DungeonBonusKind[] = ['might', 'guard', 'fortune'];

/** What leads the floor: nobody on an ordinary one. */
export function getDungeonFloorRole(floor: number): EncounterMobRole {
  if (floor % DUNGEON_CONSTANTS.MINI_BOSS_FLOOR_INTERVAL === 0) return 'mini_boss';
  return floor % DUNGEON_CONSTANTS.ELITE_FLOOR_INTERVAL === 0 ? 'elite' : 'trash';
}

/** One bonus of each kind, so the choice is always between strength, safety and fortune. */
export function rollDungeonBonusOffer(rng: () => number = Math.random): DungeonBonusId[] {
  const ids = Object.keys(DUNGEON_BONUSES) as DungeonBonusId[];
  return BONUS_KINDS.map((kind) => pick(ids.filter((id) => DUNGEON_BONUSES[id].kind === kind), rng));
}

/**
 * Rolls what waits on a floor and what its bonuses are. The caller keeps the plan for the week, so that everybody meets
 * the same floor. Returns null if no family has an ordinary monster.
 */
export function rollDungeonFloor(
  floor: number,
  families: readonly DungeonFamily[],
  rng: () => number = Math.random,
): DungeonFloorPlan | null {
  const withOrdinaryMobs = families.filter((family) => membersOf(family, 'trash').length > 0);
  if (withOrdinaryMobs.length === 0) return null;

  const family = pick(withOrdinaryMobs, rng);
  const ordinary = membersOf(family, 'trash');
  const leaderRole = getDungeonFloorRole(floor);
  const { min, max } = leaderRole === 'trash' ? DUNGEON_CONSTANTS.MOBS_PER_FLOOR : DUNGEON_CONSTANTS.ESCORTS;
  const ordinaryCount = min + Math.floor(rng() * (max - min + 1));

  const mobs = Array.from({ length: ordinaryCount }, () => ({
    mobTemplateId: pick(ordinary, rng),
    role: 'trash' as EncounterMobRole,
  }));
  if (leaderRole !== 'trash') {
    const leaders = membersOf(family, leaderRole);
    mobs.push({ mobTemplateId: pick(leaders.length > 0 ? leaders : ordinary, rng), role: leaderRole });
  }

  return {
    mobFamilyId: family.id,
    mobs: mobs.map((mob, slot) => ({ slot, ...mob, prefix: rollMobPrefix() })),
    bonusOffer: rollDungeonBonusOffer(rng),
  };
}

function membersOf(family: DungeonFamily, role: EncounterMobRole): string[] {
  return family.members
    .filter((member) => normalizeEncounterMobRole(member.role) === role)
    .map((member) => member.mobTemplateId);
}

function pick<T>(list: readonly T[], rng: () => number): T {
  return list[Math.floor(rng() * list.length)]!;
}
