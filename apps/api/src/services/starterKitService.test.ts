import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./equipmentService', () => ({ invalidateEquipmentCache: vi.fn() }));

import {
  STARTER_LOADOUT,
  TUTORIAL_COMPLETED,
  TUTORIAL_STEP_COMBAT,
  TUTORIAL_STEP_WELCOME,
} from '@pocketrealm/shared';
import { mockPrisma } from '../__test__/setup';
import { invalidateEquipmentCache } from './equipmentService';
import { claimStarterWeapon } from './starterKitService';

function mockPlayer({ tutorialStep, templates }: { tutorialStep: number; templates: number }) {
  mockPrisma.item.findFirst.mockResolvedValue(null);
  mockPrisma.item.create.mockResolvedValueOnce({ id: 'weapon' }).mockResolvedValueOnce({ id: 'headgear' });
  mockPrisma.itemTemplate.findUnique.mockResolvedValue({
    id: STARTER_LOADOUT.starterWeaponIds.ranged,
    maxDurability: 70,
  });
  mockPrisma.itemTemplate.findFirst.mockResolvedValue({ id: 'template-cap', maxDurability: 60 });
  mockPrisma.combatTemplate.count.mockResolvedValue(templates);
  mockPrisma.player.findUniqueOrThrow.mockResolvedValue({ id: 'p1', tutorialStep, currentZoneId: 'forest' });
  mockPrisma.zoneMobFamily.findFirst.mockResolvedValue({
    mobFamilyId: 'vermin',
    mobFamily: { name: 'Vermin', siteNounSmall: 'Nest' },
  });
  mockPrisma.mobTemplate.findFirst.mockImplementation(
    async ({ where }: { where: { name: string } }) => ({ id: where.name }),
  );
}

describe('claimStarterWeapon', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockPrisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) => run(mockPrisma));
  });

  it('leads a new player straight to the first fight', async () => {
    mockPlayer({ tutorialStep: TUTORIAL_STEP_WELCOME, templates: 0 });

    const claim = await claimStarterWeapon('p1', 'ranged');

    expect(claim).toEqual({ itemId: 'weapon', tutorialStep: TUTORIAL_STEP_COMBAT });
    // Otherwise two requests of the same moment both find no earlier claim
    expect(mockPrisma.$queryRaw).toHaveBeenCalledBefore(mockPrisma.item.findFirst);
    expect(mockPrisma.playerEquipment.updateMany).toHaveBeenCalledWith({
      where: { playerId: 'p1', slot: 'main_hand', itemId: null },
      data: { itemId: 'weapon' },
    });
    expect(invalidateEquipmentCache).toHaveBeenCalledWith('p1');
    expect(mockPrisma.combatTemplate.create).toHaveBeenCalledWith({
      data: {
        playerId: 'p1',
        name: 'First Strike',
        isActive: true,
        slots: {
          create: [
            { actionId: 'heavy_attack', sortOrder: 0 },
            { actionId: 'normal_attack', sortOrder: 1 },
            { actionId: 'normal_attack', sortOrder: 2 },
            { actionId: 'light_attack', sortOrder: 3 },
          ],
        },
      },
    });
    // A season has copies with the same names
    expect(mockPrisma.itemTemplate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: 'Boar Leather Cap', seasonId: null } }),
    );
    expect(mockPrisma.item.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ownerId: 'p1', templateId: 'template-cap' }) }),
    );
    const site = mockPrisma.encounterSite.create.mock.calls[0][0].data;
    expect(site).toMatchObject({ playerId: 'p1', zoneId: 'forest', name: 'Small Vermin Nest' });
    expect(site.mobs.mobs.map((mob: { mobTemplateId: string }) => mob.mobTemplateId))
      .toEqual(['Field Mouse', 'Field Mouse', 'Forest Rat']);
    expect(mockPrisma.player.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { tutorialStep: TUTORIAL_STEP_COMBAT },
    });
  });

  it('keeps the template of a new player who already has one', async () => {
    mockPlayer({ tutorialStep: TUTORIAL_STEP_WELCOME, templates: 1 });

    await claimStarterWeapon('p1', 'ranged');

    expect(mockPrisma.combatTemplate.create).not.toHaveBeenCalled();
    expect(mockPrisma.encounterSite.create).toHaveBeenCalled();
  });

  it('gives only the weapon to a player who is past the start', async () => {
    mockPlayer({ tutorialStep: TUTORIAL_COMPLETED, templates: 0 });

    const claim = await claimStarterWeapon('p1', 'ranged');

    expect(claim).toEqual({ itemId: 'weapon' });
    expect(mockPrisma.item.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.playerEquipment.updateMany).not.toHaveBeenCalled();
    expect(mockPrisma.combatTemplate.create).not.toHaveBeenCalled();
    expect(mockPrisma.encounterSite.create).not.toHaveBeenCalled();
    expect(mockPrisma.player.update).not.toHaveBeenCalled();
  });

  it('refuses a second weapon', async () => {
    mockPlayer({ tutorialStep: TUTORIAL_STEP_WELCOME, templates: 0 });
    mockPrisma.item.findFirst.mockResolvedValue({ id: 'first-weapon' });

    await expect(claimStarterWeapon('p1', 'magic'))
      .rejects.toMatchObject({ statusCode: 400, code: 'ALREADY_CLAIMED' });
    expect(mockPrisma.item.create).not.toHaveBeenCalled();
  });
});
