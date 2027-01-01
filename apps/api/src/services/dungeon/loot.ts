import { prisma, type Prisma } from '@pocketrealm/database';
import type { DungeonBonusId, DungeonLootItem, DungeonPayout, EncounterMobRole } from '@pocketrealm/shared';
import { getDungeonLootDifficulty, getDungeonLootRarity, rollDungeonLootCount } from '@pocketrealm/game-engine';
import { pickWeighted } from '../../utils/pickWeighted';
import { getChestDropEntriesTx } from '../chestService';
import { grantDropsTx, rollDrop, type DropGrantResult } from '../dropRollingService';
import { storePendingLoot } from '../pendingLootService';

/** Loot as a run keeps it until it ends */
export type DungeonLoot = Pick<DungeonLootItem, 'itemTemplateId' | 'quantity'>[];

export function addDungeonLoot(loot: DungeonLoot, more: DungeonLoot): DungeonLoot {
  const quantities = new Map(loot.map(({ itemTemplateId, quantity }) => [itemTemplateId, quantity]));
  for (const { itemTemplateId, quantity } of more) {
    quantities.set(itemTemplateId, (quantities.get(itemTemplateId) ?? 0) + quantity);
  }
  return [...quantities].map(([itemTemplateId, quantity]) => ({ itemTemplateId, quantity }));
}

/** Rolls what a cleared floor gives: finds from the chests of the monsters in those zones that suit the player's level. */
export async function rollDungeonFinds({ floor, level, roles, bonuses, byHand, seasonId }: {
  floor: number;
  level: number;
  roles: EncounterMobRole[];
  bonuses: DungeonBonusId[];
  byHand: boolean;
  seasonId: string | null;
}): Promise<DungeonLoot> {
  const count = rollDungeonLootCount(roles, bonuses, byHand);
  const sources = await prisma.zoneMobFamily.findMany({
    where: { zone: { seasonId, difficulty: getDungeonLootDifficulty(level) } },
    select: { zoneId: true, mobFamilyId: true },
  });
  const finds = await Promise.all(Array.from({ length: count }, async () => {
    const source = pickWeighted(sources, () => 1);
    return source && rollDrop(await getChestDropEntriesTx(
      prisma, source.mobFamilyId, getDungeonLootRarity(floor), source.zoneId, seasonId,
    ));
  }));
  return addDungeonLoot([], finds.filter((find) => find !== null));
}

export async function describeDungeonLoot(loot: DungeonLoot): Promise<DungeonLootItem[]> {
  const templates = await prisma.itemTemplate.findMany({
    where: { id: { in: loot.map(({ itemTemplateId }) => itemTemplateId) } },
    select: { id: true, name: true, itemType: true },
  });
  const templateById = new Map(templates.map(({ id, ...itemTemplate }) => [id, itemTemplate]));
  return loot.flatMap(({ itemTemplateId, quantity }) => {
    const itemTemplate = templateById.get(itemTemplateId);
    return itemTemplate ? [{ itemTemplateId, ...itemTemplate, quantity }] : [];
  });
}

/** Puts loot into the backpack. What has no room there is in the overflow. */
export async function grantDungeonLootTx(
  tx: Prisma.TransactionClient,
  playerId: string,
  loot: DungeonLoot,
  availableSlots: number,
): Promise<DropGrantResult> {
  const templates = await tx.itemTemplate.findMany({
    where: { id: { in: loot.map(({ itemTemplateId }) => itemTemplateId) } },
    select: { id: true, itemType: true, stackable: true, maxDurability: true },
  });
  const templateById = new Map(templates.map(({ id, ...itemTemplate }) => [id, itemTemplate]));
  const drops = loot.flatMap((entry) => {
    const itemTemplate = templateById.get(entry.itemTemplateId);
    return itemTemplate ? [{ ...entry, itemTemplate }] : [];
  });
  return grantDropsTx(tx, playerId, drops, 'common', availableSlots);
}

/** What the player takes home. What had no room in the backpack waits like any other loot. */
export async function describeDungeonPayout(
  playerId: string,
  loot: DungeonLoot,
  overflow: DropGrantResult['overflow'],
): Promise<DungeonPayout> {
  return {
    loot: await describeDungeonLoot(loot),
    pendingLootSessionId: overflow.length > 0 ? await storePendingLoot(playerId, overflow) : null,
  };
}
