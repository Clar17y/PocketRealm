import { prisma, type Prisma } from '@pocketrealm/database';
import type { DungeonBonusId, DungeonMobSlot, ExpeditionMobState } from '@pocketrealm/shared';
import { applyMobPrefix, isDungeonBonusId, rollDungeonFloor, scaleDungeonMob } from '@pocketrealm/game-engine';
import { AppError } from '../../middleware/errorHandler';
import { ENCOUNTER_MOB_SELECT, toEncounterMobTemplate, toRoomMob } from '../encounterSiteCombatCore';

export interface DungeonFloorData {
  floor: number;
  mobFamilyId: string;
  mobFamilyName: string;
  mobs: DungeonMobSlot[];
  bonusOffer: DungeonBonusId[];
}

/** A floor of a week's dungeon. Whoever gets there first rolls it, and from then on it is the same for everybody. */
export async function getDungeonFloor(week: string, floor: number): Promise<DungeonFloorData> {
  const known = await findFloor(week, floor);
  if (known) return known;

  // In a fixed order, so that the same dice roll the same floor on every server
  const families = await prisma.mobFamily.findMany({
    orderBy: { id: 'asc' },
    select: {
      id: true,
      members: {
        where: { mobTemplate: { seasonId: null } },
        orderBy: { mobTemplateId: 'asc' },
        select: { mobTemplateId: true, role: true },
      },
    },
  });
  const plan = rollDungeonFloor(floor, families);
  if (!plan) throw new AppError(503, 'The dungeon is empty', 'DUNGEON_EMPTY');

  // Somebody else can get there at the same moment, also on another server. The first one counts.
  await prisma.dungeonFloor.createMany({
    data: {
      week,
      floor,
      mobFamilyId: plan.mobFamilyId,
      mobs: plan.mobs as unknown as Prisma.InputJsonArray,
      bonusOffer: plan.bonusOffer,
    },
    skipDuplicates: true,
  });
  return (await findFloor(week, floor))!;
}

async function findFloor(week: string, floor: number): Promise<DungeonFloorData | null> {
  const row = await prisma.dungeonFloor.findUnique({
    where: { week_floor: { week, floor } },
    include: { mobFamily: { select: { name: true } } },
  });
  return row && {
    floor,
    mobFamilyId: row.mobFamilyId,
    mobFamilyName: row.mobFamily.name,
    mobs: row.mobs as unknown as DungeonMobSlot[],
    bonusOffer: (row.bonusOffer as unknown[]).filter(isDungeonBonusId),
  };
}

/** The monsters of a floor, as strong as it is deep and as the player's level asks for, and the XP for all of them. */
export async function loadDungeonMobs(
  { floor, mobFamilyId, mobFamilyName, mobs }: DungeonFloorData,
  playerLevel: number,
): Promise<{ mobs: ExpeditionMobState[]; xpReward: number }> {
  const rows = await prisma.mobTemplate.findMany({
    where: { id: { in: mobs.map((mob) => mob.mobTemplateId) } },
    select: {
      ...ENCOUNTER_MOB_SELECT,
      familyMembers: { where: { mobFamilyId }, orderBy: { role: 'asc' }, take: 1, select: { role: true } },
    },
  });
  const rowById = new Map(rows.map((row) => [row.id, row]));

  const roomMobs = mobs.flatMap((slot) => {
    const row = rowById.get(slot.mobTemplateId);
    if (!row) return [];
    const { familyMembers: [member], ...template } = row;
    const prefixed = applyMobPrefix(toEncounterMobTemplate(template), slot.prefix);
    return toRoomMob(scaleDungeonMob(prefixed, member?.role ?? 'trash', playerLevel, floor), slot, mobFamilyName);
  });
  return {
    mobs: roomMobs.map(({ mob }) => mob),
    xpReward: roomMobs.reduce((sum, { xpReward }) => sum + xpReward, 0),
  };
}
