import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PREMIUM_CONSTANTS, SKILL_POINT_CONSTANTS } from '@pocketrealm/shared';

import { mockPrisma } from '../__test__/setup';
import {
  createTemplate,
  getTemplates,
  getActiveTemplate,
  setActiveTemplate,
  updateTemplate,
  deleteTemplate,
  validateTemplateSlots,
} from './combatTemplateService';

beforeEach(() => {
  vi.clearAllMocks();
});

const PLAYER_ID = 'player-1';
const TEMPLATE_ID = 'template-1';

function makeSlot(overrides: Record<string, any> = {}) {
  return {
    id: 'slot-1',
    templateId: TEMPLATE_ID,
    sortOrder: 0,
    actionId: 'light_attack',
    conditionType: null,
    resource: null,
    threshold: null,
    effectName: null,
    thenActionId: null,
    aim: null,
    ...overrides,
  };
}

function makeReaction(overrides: Record<string, any> = {}) {
  return {
    id: 'reaction-1',
    templateId: TEMPLATE_ID,
    sortOrder: 0,
    conditionType: 'physical_announced',
    resource: null,
    threshold: 20,
    effectName: null,
    actionId: 'counter',
    aim: null,
    ...overrides,
  };
}

function makeRecord(overrides: Record<string, any> = {}) {
  return {
    id: TEMPLATE_ID,
    playerId: PLAYER_ID,
    name: 'My Template',
    isActive: false,
    slots: [makeSlot()],
    reactions: [],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

const WITH_ALL_PARTS = {
  slots: { orderBy: { sortOrder: 'asc' }, include: { aim: true } },
  reactions: { orderBy: { sortOrder: 'asc' } },
};

/** What the database holds after the change. */
function mockSavedTemplate(overrides: Record<string, any> = {}) {
  const record = makeRecord(overrides);
  mockPrisma.combatTemplate.create.mockResolvedValue(record);
  mockPrisma.combatTemplate.findUniqueOrThrow.mockResolvedValue(record);
}

describe('createTemplate', () => {
  it('creates a template; first one is auto-active', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ isPremium: false });
    mockPrisma.combatTemplate.count.mockResolvedValue(0);
    mockSavedTemplate({ isActive: true });

    const result = await createTemplate(PLAYER_ID, 'My Template', [{ actionId: 'light_attack' }]);

    expect(mockPrisma.combatTemplate.create).toHaveBeenCalledWith({
      data: { playerId: PLAYER_ID, name: 'My Template', isActive: true },
    });
    expect(mockPrisma.combatTemplateSlot.createMany).toHaveBeenCalledWith({
      data: [{
        id: expect.any(String),
        templateId: TEMPLATE_ID,
        sortOrder: 0,
        actionId: 'light_attack',
        conditionType: null,
        resource: null,
        threshold: null,
        effectName: null,
        thenActionId: null,
      }],
    });
    expect(mockPrisma.combatTemplate.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: TEMPLATE_ID },
      include: WITH_ALL_PARTS,
    });
    expect(result.isActive).toBe(true);
    expect(result.id).toBe(TEMPLATE_ID);
    expect(result.slots).toHaveLength(1);
    expect(result.slots[0].actionId).toBe('light_attack');
  });

  it('creates second template as NOT active', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ isPremium: false });
    mockPrisma.combatTemplate.count.mockResolvedValue(1);
    mockSavedTemplate({ isActive: false });

    const result = await createTemplate(PLAYER_ID, 'Second', [{ actionId: 'normal_attack' }]);

    expect(mockPrisma.combatTemplate.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ isActive: false }),
    });
    expect(result.isActive).toBe(false);
  });

  it('creates template with conditional slot', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ isPremium: false });
    const slotWithCondition = makeSlot({
      conditionType: 'resource_below',
      resource: 'hp',
      threshold: 30,
      thenActionId: 'defend',
    });
    mockPrisma.combatTemplate.count.mockResolvedValue(0);
    mockSavedTemplate({ isActive: true, slots: [slotWithCondition] });

    const result = await createTemplate(PLAYER_ID, 'Conditional', [{
      actionId: 'light_attack',
      condition: { type: 'resource_below', resource: 'hp', threshold: 30 },
      thenActionId: 'defend',
    }]);

    expect(result.slots[0].condition).toEqual({
      type: 'resource_below',
      resource: 'hp',
      threshold: 30,
    });
    expect(result.slots[0].thenActionId).toBe('defend');
  });

  it('saves whom a step hits and the reactions in their order', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ isPremium: false });
    mockPrisma.combatTemplate.count.mockResolvedValue(0);
    mockSavedTemplate({
      slots: [
        makeSlot({ id: 'slot-1' }),
        makeSlot({ id: 'slot-2', sortOrder: 1, aim: { slotId: 'slot-2', aim: 'strongest' } }),
      ],
      reactions: [
        makeReaction({ id: 'reaction-1' }),
        makeReaction({
          id: 'reaction-2', sortOrder: 1, conditionType: 'enemies_at_least', threshold: 3, actionId: 'heavy_attack', aim: 'weakest',
        }),
      ],
    });

    const template = await createTemplate(
      PLAYER_ID,
      'Clever',
      [{ actionId: 'light_attack' }, { actionId: 'light_attack', aim: 'strongest' }],
      [],
      [
        { actionId: 'counter', condition: { type: 'physical_announced', threshold: 20 } },
        { actionId: 'heavy_attack', condition: { type: 'enemies_at_least', threshold: 3 }, aim: 'weakest' },
      ],
    );

    const [{ data: slots }] = mockPrisma.combatTemplateSlot.createMany.mock.calls[0];
    expect(mockPrisma.combatTemplateSlotAim.createMany).toHaveBeenCalledWith({
      data: [{ slotId: slots[1].id, aim: 'strongest' }],
    });
    expect(mockPrisma.combatTemplateReaction.createMany).toHaveBeenCalledWith({
      data: [
        {
          templateId: TEMPLATE_ID, sortOrder: 0, actionId: 'counter', conditionType: 'physical_announced',
          resource: null, threshold: 20, effectName: null, aim: null,
        },
        {
          templateId: TEMPLATE_ID, sortOrder: 1, actionId: 'heavy_attack', conditionType: 'enemies_at_least',
          resource: null, threshold: 3, effectName: null, aim: 'weakest',
        },
      ],
    });
    expect(template.slots).toEqual([
      { id: 'slot-1', sortOrder: 0, actionId: 'light_attack' },
      { id: 'slot-2', sortOrder: 1, actionId: 'light_attack', aim: 'strongest' },
    ]);
    expect(template.reactions).toEqual([
      {
        id: 'reaction-1', sortOrder: 0, actionId: 'counter', isReaction: true,
        condition: { type: 'physical_announced', threshold: 20 },
      },
      {
        id: 'reaction-2', sortOrder: 1, actionId: 'heavy_attack', isReaction: true, aim: 'weakest',
        condition: { type: 'enemies_at_least', threshold: 3 },
      },
    ]);
  });

  it('rejects a reaction with an action that the player has not unlocked', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ isPremium: false });
    mockPrisma.combatTemplate.count.mockResolvedValue(0);

    await expect(createTemplate(PLAYER_ID, 'Bad', [{ actionId: 'light_attack' }], [], [
      { actionId: 'fire_bolt', condition: { type: 'enemies_at_least', threshold: 2 } },
    ])).rejects.toThrow("Action 'fire_bolt' is not available");
    expect(mockPrisma.combatTemplate.create).not.toHaveBeenCalled();
  });

  it('rejects free players when over free template limit', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ isPremium: false });
    mockPrisma.combatTemplate.count.mockResolvedValue(PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE);

    await expect(
      createTemplate(PLAYER_ID, 'Overflow', [{ actionId: 'light_attack' }]),
    ).rejects.toThrow(`Maximum ${PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE} templates allowed`);
  });

  it('allows Champion players up to the Champion template limit', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({
      account: {
        isPremium: true,
        premiumExpiresAt: new Date('2099-01-01T00:00:00.000Z'),
      },
    });
    mockPrisma.combatTemplate.count.mockResolvedValue(PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE);
    mockSavedTemplate({ isActive: false });

    await expect(
      createTemplate(PLAYER_ID, 'Champion Template', [{ actionId: 'light_attack' }]),
    ).resolves.toMatchObject({ id: TEMPLATE_ID });
  });

  it('rejects Champion players when over Champion template limit', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({
      account: {
        isPremium: true,
        premiumExpiresAt: new Date('2099-01-01T00:00:00.000Z'),
      },
    });
    mockPrisma.combatTemplate.count.mockResolvedValue(PREMIUM_CONSTANTS.TEMPLATE_LIMIT_CHAMPION);

    await expect(
      createTemplate(PLAYER_ID, 'Overflow', [{ actionId: 'light_attack' }]),
    ).rejects.toThrow(`Maximum ${PREMIUM_CONSTANTS.TEMPLATE_LIMIT_CHAMPION} templates allowed`);
  });

  it('treats expired premium players as free for template limits', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({
      account: {
        isPremium: true,
        premiumExpiresAt: new Date('2025-12-31T23:59:59.000Z'),
      },
    });
    mockPrisma.combatTemplate.count.mockResolvedValue(PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE);

    await expect(
      createTemplate(PLAYER_ID, 'Overflow', [{ actionId: 'light_attack' }]),
    ).rejects.toThrow(`Maximum ${PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE} templates allowed`);
  });

  it('rejects unknown action IDs', async () => {
    mockPrisma.player.findUnique.mockResolvedValue({ isPremium: false });
    mockPrisma.combatTemplate.count.mockResolvedValue(0);

    await expect(
      createTemplate(PLAYER_ID, 'Bad', [{ actionId: 'nonexistent_action' }]),
    ).rejects.toThrow("Unknown action 'nonexistent_action'");
  });
});

describe('getTemplates', () => {
  it('returns all templates for player', async () => {
    const records = [
      makeRecord({ id: 'a', name: 'First', isActive: true }),
      makeRecord({ id: 'b', name: 'Second', isActive: false }),
    ];
    mockPrisma.combatTemplate.findMany.mockResolvedValue(records);

    const result = await getTemplates(PLAYER_ID);

    expect(mockPrisma.combatTemplate.findMany).toHaveBeenCalledWith({
      where: { playerId: PLAYER_ID },
      orderBy: { createdAt: 'asc' },
      include: WITH_ALL_PARTS,
    });
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('First');
    expect(result[1].name).toBe('Second');
  });
});

describe('getActiveTemplate', () => {
  it('returns the reactions before the steps', async () => {
    mockPrisma.combatTemplate.findFirst.mockResolvedValue(makeRecord({ isActive: true, reactions: [makeReaction()] }));

    expect(await getActiveTemplate(PLAYER_ID)).toEqual([
      {
        id: 'reaction-1', sortOrder: 0, actionId: 'counter', isReaction: true,
        condition: { type: 'physical_announced', threshold: 20 },
      },
      { id: 'slot-1', sortOrder: 0, actionId: 'light_attack' },
    ]);
  });

  it('returns active template slots', async () => {
    const slots = [
      makeSlot({ id: 'slot-1', sortOrder: 0, actionId: 'heavy_attack' }),
      makeSlot({ id: 'slot-2', sortOrder: 1, actionId: 'defend' }),
    ];
    mockPrisma.combatTemplate.findFirst.mockResolvedValue(makeRecord({ isActive: true, slots }));

    const result = await getActiveTemplate(PLAYER_ID);

    expect(result).toEqual([
      { id: 'slot-1', sortOrder: 0, actionId: 'heavy_attack' },
      { id: 'slot-2', sortOrder: 1, actionId: 'defend' },
    ]);
  });

  it('returns default when no active template', async () => {
    mockPrisma.combatTemplate.findFirst.mockResolvedValue(null);

    const result = await getActiveTemplate(PLAYER_ID);

    expect(result).toEqual([{
      id: 'default',
      sortOrder: 0,
      actionId: SKILL_POINT_CONSTANTS.DEFAULT_ACTION_ID,
    }]);
  });
});

describe('setActiveTemplate', () => {
  it('deactivates all and activates chosen template', async () => {
    mockPrisma.combatTemplate.findFirst.mockResolvedValue(makeRecord());

    await setActiveTemplate(PLAYER_ID, TEMPLATE_ID);

    expect(mockPrisma.$queryRaw.mock.calls.map(([, held]: unknown[]) => held)).toEqual([[PLAYER_ID]]);
    expect(mockPrisma.$queryRaw).toHaveBeenCalledBefore(mockPrisma.combatTemplate.updateMany);
    expect(mockPrisma.combatTemplate.updateMany).toHaveBeenCalledWith({
      where: { playerId: PLAYER_ID },
      data: { isActive: false },
    });
    expect(mockPrisma.combatTemplate.update).toHaveBeenCalledWith({
      where: { id: TEMPLATE_ID },
      data: { isActive: true },
    });
  });

  it('rejects non-existent template', async () => {
    mockPrisma.combatTemplate.findFirst.mockResolvedValue(null);

    await expect(setActiveTemplate(PLAYER_ID, 'missing')).rejects.toThrow('Template not found');
  });
});

describe('updateTemplate', () => {
  it('updates name only', async () => {
    const record = makeRecord({ name: 'Original' });
    mockPrisma.combatTemplate.findFirst.mockResolvedValueOnce(record);
    mockPrisma.combatTemplate.update.mockResolvedValue(makeRecord({ name: 'Renamed' }));
    mockPrisma.combatTemplate.findUniqueOrThrow.mockResolvedValue(makeRecord({ name: 'Renamed' }));

    const result = await updateTemplate(PLAYER_ID, TEMPLATE_ID, 'Renamed');

    expect(mockPrisma.combatTemplate.update).toHaveBeenCalledWith({
      where: { id: TEMPLATE_ID },
      data: { name: 'Renamed' },
    });
    expect(result.name).toBe('Renamed');
  });

  it('replaces slots via delete + createMany', async () => {
    const updatedSlots = [
      makeSlot({ id: 'new-1', sortOrder: 0, actionId: 'defend' }),
      makeSlot({ id: 'new-2', sortOrder: 1, actionId: 'normal_attack' }),
    ];
    mockPrisma.combatTemplate.findFirst.mockResolvedValueOnce(makeRecord());
    mockPrisma.combatTemplate.findUniqueOrThrow.mockResolvedValue(makeRecord({ slots: updatedSlots }));

    const result = await updateTemplate(PLAYER_ID, TEMPLATE_ID, undefined, [
      { actionId: 'defend' },
      { actionId: 'normal_attack' },
    ]);

    expect(mockPrisma.$queryRaw).toHaveBeenCalledBefore(mockPrisma.combatTemplateSlot.deleteMany);
    expect(mockPrisma.combatTemplateSlot.deleteMany).toHaveBeenCalledWith({
      where: { templateId: TEMPLATE_ID },
    });
    expect(mockPrisma.combatTemplateSlot.createMany).toHaveBeenCalledWith({
      data: [
        {
          id: expect.any(String),
          templateId: TEMPLATE_ID,
          sortOrder: 0,
          actionId: 'defend',
          conditionType: null,
          resource: null,
          threshold: null,
          effectName: null,
          thenActionId: null,
        },
        {
          id: expect.any(String),
          templateId: TEMPLATE_ID,
          sortOrder: 1,
          actionId: 'normal_attack',
          conditionType: null,
          resource: null,
          threshold: null,
          effectName: null,
          thenActionId: null,
        },
      ],
    });
    expect(result.slots).toHaveLength(2);
    expect(mockPrisma.combatTemplateReaction.deleteMany).not.toHaveBeenCalled();
  });

  it('replaces the reactions without touching the slots', async () => {
    mockPrisma.combatTemplate.findFirst.mockResolvedValueOnce(makeRecord());
    mockSavedTemplate({ reactions: [makeReaction()] });

    await updateTemplate(PLAYER_ID, TEMPLATE_ID, undefined, undefined, [], [
      { actionId: 'counter', condition: { type: 'physical_announced', threshold: 20 } },
    ]);

    expect(mockPrisma.combatTemplateReaction.deleteMany).toHaveBeenCalledWith({ where: { templateId: TEMPLATE_ID } });
    expect(mockPrisma.combatTemplateReaction.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ templateId: TEMPLATE_ID, sortOrder: 0, actionId: 'counter' })],
    });
    expect(mockPrisma.combatTemplateSlot.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects non-existent template', async () => {
    mockPrisma.combatTemplate.findFirst.mockResolvedValue(null);

    await expect(updateTemplate(PLAYER_ID, 'missing', 'Name')).rejects.toThrow(
      'Template not found',
    );
  });
});

describe('deleteTemplate', () => {
  it('deletes non-active template', async () => {
    mockPrisma.combatTemplate.findFirst.mockResolvedValue(makeRecord({ isActive: false }));

    await deleteTemplate(PLAYER_ID, TEMPLATE_ID);

    expect(mockPrisma.combatTemplate.delete).toHaveBeenCalledWith({
      where: { id: TEMPLATE_ID },
    });
  });

  it('rejects deleting active template', async () => {
    mockPrisma.combatTemplate.findFirst.mockResolvedValue(makeRecord({ isActive: true }));

    await expect(deleteTemplate(PLAYER_ID, TEMPLATE_ID)).rejects.toThrow(
      'Cannot delete the active template',
    );
  });
});

describe('what another request changes while one waits for the player', () => {
  const slots = [{ actionId: 'light_attack' }];
  const isHeld = () => mockPrisma.$queryRaw.mock.calls.length > 0;

  it('takes the last place for a template only once', async () => {
    const limit = PREMIUM_CONSTANTS.TEMPLATE_LIMIT_FREE;
    mockPrisma.player.findUnique.mockResolvedValue({ isPremium: false });
    mockPrisma.combatTemplate.count.mockImplementation(async () => (isHeld() ? limit : limit - 1));

    await expect(createTemplate(PLAYER_ID, 'Second', slots)).rejects.toMatchObject({ code: 'TEMPLATE_LIMIT' });
    expect(mockPrisma.combatTemplate.create).not.toHaveBeenCalled();
  });

  it.each([
    ['activate', () => setActiveTemplate(PLAYER_ID, TEMPLATE_ID)],
    ['update', () => updateTemplate(PLAYER_ID, TEMPLATE_ID, 'New name', slots)],
    ['delete', () => deleteTemplate(PLAYER_ID, TEMPLATE_ID)],
  ])('has no template left to %s', async (_name, change) => {
    mockPrisma.combatTemplate.findFirst.mockImplementation(async () => (isHeld() ? null : makeRecord()));

    await expect(change()).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
    expect(mockPrisma.combatTemplate.updateMany).not.toHaveBeenCalled();
    expect(mockPrisma.combatTemplate.update).not.toHaveBeenCalled();
    expect(mockPrisma.combatTemplate.delete).not.toHaveBeenCalled();
    expect(mockPrisma.combatTemplateSlot.deleteMany).not.toHaveBeenCalled();
  });

  it('keeps a template that has become the active one', async () => {
    mockPrisma.combatTemplate.findFirst.mockImplementation(async () => makeRecord({ isActive: isHeld() }));

    await expect(deleteTemplate(PLAYER_ID, TEMPLATE_ID)).rejects.toMatchObject({ code: 'ACTIVE_TEMPLATE' });
    expect(mockPrisma.combatTemplate.delete).not.toHaveBeenCalled();
  });
});

describe('validateTemplateSlots', () => {
  it('accepts base actions', () => {
    expect(() =>
      validateTemplateSlots([{ actionId: 'light_attack' }, { actionId: 'defend' }]),
    ).not.toThrow();
  });

  it('rejects empty template', () => {
    expect(() => validateTemplateSlots([])).toThrow('Template must have at least one action');
  });

  it('accepts unlocked talent actions', () => {
    expect(() =>
      validateTemplateSlots(
        [{ actionId: 'fire_bolt' }],
        ['fire_bolt'],
      ),
    ).not.toThrow();
  });

  it('rejects unknown actionId', () => {
    expect(() =>
      validateTemplateSlots([{ actionId: 'nonexistent' }]),
    ).toThrow("Unknown action 'nonexistent'");
  });

  it('rejects valid action not unlocked by player', () => {
    expect(() =>
      validateTemplateSlots([{ actionId: 'fire_bolt' }]),
    ).toThrow("Action 'fire_bolt' is not available");
  });

  it('validates thenActionId against definition registry', () => {
    expect(() =>
      validateTemplateSlots([{
        actionId: 'light_attack',
        condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
        thenActionId: 'unavailable_action',
      }]),
    ).toThrow("Unknown action 'unavailable_action'");
  });

  it('validates thenActionId against available actions', () => {
    expect(() =>
      validateTemplateSlots([{
        actionId: 'light_attack',
        condition: { type: 'resource_below', resource: 'hp', threshold: 50 },
        thenActionId: 'fire_bolt',
      }]),
    ).toThrow("Action 'fire_bolt' is not available");
  });

  // Condition field consistency (resource/threshold, effectName, thenActionId pairing)
  // is validated by Zod schemas in the route layer, not the service layer.

  it('accepts valid conditional slot', () => {
    expect(() =>
      validateTemplateSlots([{
        actionId: 'light_attack',
        condition: { type: 'resource_below', resource: 'hp', threshold: 30 },
        thenActionId: 'defend',
      }]),
    ).not.toThrow();
  });

  it('accepts valid buff condition slot', () => {
    expect(() =>
      validateTemplateSlots([{
        actionId: 'normal_attack',
        condition: { type: 'has_debuff', effectName: 'poison' },
        thenActionId: 'minor_heal',
      }], ['minor_heal']),
    ).not.toThrow();
  });
});
