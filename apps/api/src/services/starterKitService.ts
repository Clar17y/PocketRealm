import { prisma, type Prisma } from '@pocketrealm/database';
import {
  STARTER_LOADOUT,
  TUTORIAL_STEP_COMBAT,
  TUTORIAL_STEP_STARTER_WEAPON,
  TUTORIAL_STEP_WELCOME,
} from '@pocketrealm/shared';
import { AppError } from '../middleware/errorHandler';
import { lockPlayers } from '../utils/rowLocks';
import { invalidateEquipmentCache } from './equipmentService';
import { createStarterSite } from './zoneDiscoveryService';

type WeaponType = keyof typeof STARTER_LOADOUT.starterWeaponIds;

interface StarterWeaponClaim {
  itemId: string;
  /** Only if the claim led to the first fight. */
  tutorialStep?: number;
}

async function giveItem(
  tx: Prisma.TransactionClient,
  playerId: string,
  template: { id: string; maxDurability: number },
): Promise<string> {
  const item = await tx.item.create({
    data: {
      ownerId: playerId,
      templateId: template.id,
      rarity: 'common',
      quantity: 1,
      maxDurability: template.maxDurability,
      currentDurability: template.maxDurability,
    },
    select: { id: true },
  });
  return item.id;
}

/** The weapon in the hand, a ready-made plan, monsters nearby, and headgear in the bag for the lesson after the fight. */
async function prepareFirstFight(
  tx: Prisma.TransactionClient,
  player: { id: string; currentZoneId: string | null },
  weaponType: WeaponType,
  weaponId: string,
): Promise<void> {
  const { headgearNames, plan, firstFightMobNames } = STARTER_LOADOUT;

  await tx.playerEquipment.updateMany({
    where: { playerId: player.id, slot: 'main_hand', itemId: null },
    data: { itemId: weaponId },
  });

  if (await tx.combatTemplate.count({ where: { playerId: player.id } }) === 0) {
    await tx.combatTemplate.create({
      data: {
        playerId: player.id,
        name: plan.name,
        isActive: true,
        slots: { create: plan.actionIds.map((actionId, sortOrder) => ({ actionId, sortOrder })) },
      },
    });
  }

  const headgear = await tx.itemTemplate.findFirst({
    where: { name: headgearNames[weaponType], seasonId: null },
    select: { id: true, maxDurability: true },
  });
  if (headgear) await giveItem(tx, player.id, headgear);

  if (player.currentZoneId) {
    await createStarterSite(tx, player.id, player.currentZoneId, firstFightMobNames);
  }

  await tx.player.update({
    where: { id: player.id },
    data: { tutorialStep: TUTORIAL_STEP_COMBAT },
  });
}

/**
 * Gives a player one of the starter weapons, only once. At the start of the tutorial it also leads straight to the
 * first fight. Only there, because a player who gets rid of the weapon can claim another one.
 */
export async function claimStarterWeapon(playerId: string, weaponType: WeaponType): Promise<StarterWeaponClaim> {
  const claim = await prisma.$transaction(async (tx): Promise<StarterWeaponClaim> => {
    await lockPlayers(tx, playerId);

    // Check if player already claimed a starter weapon (any of the 3 types)
    const existingClaim = await tx.item.findFirst({
      where: { ownerId: playerId, templateId: { in: Object.values(STARTER_LOADOUT.starterWeaponIds) } },
      select: { id: true },
    });
    if (existingClaim) {
      throw new AppError(400, 'Starter weapon already claimed', 'ALREADY_CLAIMED');
    }

    const weapon = await tx.itemTemplate.findUnique({
      where: { id: STARTER_LOADOUT.starterWeaponIds[weaponType] },
      select: { id: true, maxDurability: true },
    });
    if (!weapon) {
      throw new AppError(500, 'Starter weapon template missing', 'MISSING_TEMPLATE');
    }

    const itemId = await giveItem(tx, playerId, weapon);
    const player = await tx.player.findUniqueOrThrow({
      where: { id: playerId },
      select: { id: true, tutorialStep: true, currentZoneId: true },
    });
    if (player.tutorialStep !== TUTORIAL_STEP_WELCOME && player.tutorialStep !== TUTORIAL_STEP_STARTER_WEAPON) {
      return { itemId };
    }

    await prepareFirstFight(tx, player, weaponType, itemId);
    return { itemId, tutorialStep: TUTORIAL_STEP_COMBAT };
  });

  await invalidateEquipmentCache(playerId);
  return claim;
}
