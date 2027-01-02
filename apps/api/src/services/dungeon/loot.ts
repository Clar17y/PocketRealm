import { prisma, type Prisma } from '@pocketrealm/database';
import type { DungeonBonusId, DungeonLootItem, DungeonPayout, ExpeditionMobState } from '@pocketrealm/shared';
import { rollDungeonDrops } from '@pocketrealm/game-engine';
import { grantDropsTx, rollDrop } from '../dropRollingService';
import { storePendingLoot } from '../pendingLootService';
import type { GrantedItemIds } from '../stateUpdateHelpers';

/** Loot as a run keeps it until it ends */
export type DungeonLoot = Pick<DungeonLootItem, 'itemTemplateId' | 'quantity'>[];

export function addDungeonLoot(loot: DungeonLoot, more: DungeonLoot): DungeonLoot {
  const quantities = new Map(loot.map(({ itemTemplateId, quantity }) => [itemTemplateId, quantity]));
  for (const { itemTemplateId, quantity } of more) {
    quantities.set(itemTemplateId, (quantities.get(itemTemplateId) ?? 0) + quantity);
  }
  return [...quantities].map(([itemTemplateId, quantity]) => ({ itemTemplateId, quantity }));
}

interface MobDrop {
  mobTemplateId: string;
  itemTemplateId: string;
  dropChance: number;
  minQuantity: number;
  maxQuantity: number;
}

/** Rolls what the beaten monsters of a floor drop: the same as everywhere, but the deeper the more often. */
export async function rollDungeonFinds({ floor, mobs, bonuses, byHand, seasonId }: {
  floor: number;
  mobs: ExpeditionMobState[];
  bonuses: DungeonBonusId[];
  byHand: boolean;
  seasonId: string | null;
}): Promise<DungeonLoot> {
  // The monsters are those of the permanent realm. The player gets the items of the same names from their own.
  const drops = await prisma.$queryRaw<MobDrop[]>`
    SELECT
      d."mob_template_id" AS "mobTemplateId", own."id" AS "itemTemplateId", d."drop_chance"::float8 AS "dropChance",
      d."min_quantity" AS "minQuantity", d."max_quantity" AS "maxQuantity"
    FROM "drop_tables" d
    JOIN "item_templates" t ON t."id" = d."item_template_id"
    JOIN "item_templates" own ON own."name" = t."name" AND own."season_id" IS NOT DISTINCT FROM ${seasonId}
    WHERE d."mob_template_id" = ANY(${mobs.map(({ mobTemplateId }) => mobTemplateId)})
    ORDER BY d."id"`;
  // One monster after the other, so that the same dice find the same on every server
  const finds = mobs.flatMap(({ mobTemplateId, role }) => {
    const ownDrops = drops.filter((drop) => drop.mobTemplateId === mobTemplateId);
    return Array.from({ length: rollDungeonDrops(role ?? 'trash', floor, bonuses, byHand) }, () => rollDrop(ownDrops));
  });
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

/**
 * Puts loot into the backpack. What has no room there waits like any other loot. It is stored before the run is gone, so
 * that it can't get lost in between.
 */
export async function grantDungeonLootTx(
  tx: Prisma.TransactionClient,
  playerId: string,
  loot: DungeonLoot,
  availableSlots: number,
): Promise<GrantedItemIds & Pick<DungeonPayout, 'pendingLootSessionId'>> {
  const templates = await tx.itemTemplate.findMany({
    where: { id: { in: loot.map(({ itemTemplateId }) => itemTemplateId) } },
    select: { id: true, itemType: true, stackable: true, maxDurability: true },
  });
  const templateById = new Map(templates.map(({ id, ...itemTemplate }) => [id, itemTemplate]));
  const drops = loot.flatMap((entry) => {
    const itemTemplate = templateById.get(entry.itemTemplateId);
    return itemTemplate ? [{ ...entry, itemTemplate }] : [];
  });
  const { newItemIds, updatedItemIds, overflow } = await grantDropsTx(tx, playerId, drops, 'common', availableSlots);
  return {
    newItemIds,
    updatedItemIds,
    pendingLootSessionId: overflow.length > 0 ? await storePendingLoot(playerId, overflow) : null,
  };
}
