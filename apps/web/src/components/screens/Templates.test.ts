import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type { ResourceState } from '@pocketrealm/shared';

const { createTemplate, getActiveTemplate, getTemplatePickerSections } = vi.hoisted(() => ({
  createTemplate: vi.fn(),
  getActiveTemplate: vi.fn(),
  getTemplatePickerSections: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  createTemplate,
  updateTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  activateTemplate: vi.fn(),
  getActiveTemplate,
}));

vi.mock('@/components/common/TemplateTutorial', () => ({
  TemplateTutorial: () => null,
}));

vi.mock('./templatePickerActions', () => ({
  getTemplatePickerSections,
}));

import { Templates } from './Templates';

beforeEach(() => {
  getActiveTemplate.mockResolvedValue({ data: { slots: [], reactions: [] } });
  createTemplate.mockResolvedValue({ data: {} });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const defaultResourceState: ResourceState = {
  current: 100,
  max: 100,
  regenPerRound: 10,
  regenPerSecond: 1,
  restHealPerTurn: 0,
};

function renderTemplates(
  unlockedActions: string[] = [],
  overrides: {
    staminaState?: ResourceState;
    manaState?: ResourceState;
    templates?: React.ComponentProps<typeof Templates>['templates'];
  } = {},
) {
  return render(React.createElement(Templates, {
    templates: overrides.templates ?? [],
    unlockedActions,
    staminaState: overrides.staminaState ?? defaultResourceState,
    manaState: overrides.manaState ?? defaultResourceState,
    onLoadTemplates: vi.fn().mockResolvedValue(undefined),
    onNavigate: vi.fn(),
    onTemplateSaved: vi.fn(),
  }));
}

describe('Templates picker', () => {
  it('uses helper sections when the picker opens', () => {
    getTemplatePickerSections.mockReturnValue([
      {
        key: 'combat-core',
        title: 'Custom Combat',
        actions: [BASE_ACTION_DEFINITIONS.light_attack],
      },
      {
        key: 'utility',
        title: 'Custom Utility',
        actions: [BASE_ACTION_DEFINITIONS.minor_heal],
      },
    ]);

    renderTemplates(['minor_heal']);

    expect(getTemplatePickerSections).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /new template/i }));
    fireEvent.click(screen.getByRole('button', { name: /add action/i }));

    expect(getTemplatePickerSections).toHaveBeenCalledWith(['minor_heal']);
    expect(screen.getByText('Custom Combat')).toBeTruthy();
    expect(screen.getByText('Custom Utility')).toBeTruthy();
    expect(screen.getByText('Light Attack')).toBeTruthy();
    expect(screen.getByText('Minor Heal')).toBeTruthy();
    expect(screen.queryByText('Defend')).toBeNull();
  });

  it('limits resource preview decimals to two places', () => {
    getTemplatePickerSections.mockReturnValue([
      {
        key: 'combat-core',
        title: 'Custom Combat',
        actions: [BASE_ACTION_DEFINITIONS.light_attack],
      },
    ]);

    renderTemplates([], {
      staminaState: { ...defaultResourceState, regenPerRound: 1.2345 },
      manaState: { ...defaultResourceState, regenPerRound: 0.333333333 },
    });

    fireEvent.click(screen.getByRole('button', { name: /new template/i }));
    fireEvent.click(screen.getByRole('button', { name: /add action/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(screen.getByText('1.23/cycle')).toBeTruthy();
    expect(screen.getByText('0.33/cycle')).toBeTruthy();
    expect(screen.queryByText(/1\.2345/)).toBeNull();
    expect(screen.queryByText(/0\.333333/)).toBeNull();
  });

  it('summarizes effect conditions with player-facing copy', () => {
    renderTemplates([], {
      templates: [
        {
          id: 'template-1',
          playerId: 'player-1',
          name: 'Cleanse Rotation',
          isActive: true,
          createdAt: '2026-05-29T00:00:00.000Z',
          updatedAt: '2026-05-29T00:00:00.000Z',
          slots: [
            {
              id: 'slot-1',
              sortOrder: 0,
              actionId: 'light_attack',
              condition: { type: 'has_debuff', effectName: 'Poison' },
              thenActionId: 'use_cleanse_potion',
            },
            {
              id: 'slot-2',
              sortOrder: 1,
              actionId: 'battle_cry',
              condition: { type: 'no_buff', effectName: 'Battle Cry' },
              thenActionId: 'battle_cry',
            },
          ],
        },
      ],
    });

    expect(screen.getByText(/If Poison is affecting you/)).toBeTruthy();
    expect(screen.getByText(/Battle Cry is not active/)).toBeTruthy();
    expect(screen.queryByText(/Poison active/)).toBeNull();
    expect(screen.queryByText(/Battle Cry missing/)).toBeNull();
  });
});

describe('Templates editor', () => {
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const save = () => act(async () => press('Save'));

  /** Opens a new template whose picker offers Light Attack and Counter. */
  async function openNewTemplate() {
    const { light_attack, counter } = BASE_ACTION_DEFINITIONS;
    getTemplatePickerSections.mockReturnValue([{ key: 'combat-core', title: 'Combat', actions: [light_attack, counter] }]);
    await act(async () => { renderTemplates(); });
    press('New Template');
  }

  function add(button: 'Add Action' | 'Add Reaction', action: 'Light Attack' | 'Counter') {
    press(button);
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[action === 'Counter' ? 1 : 0]);
  }

  it('saves the target of a step, and a reaction with the condition that fits its action', async () => {
    await openNewTemplate();
    add('Add Action', 'Light Attack');
    fireEvent.click(screen.getByText('Light Attack'));
    fireEvent.change(screen.getByLabelText('Target'), { target: { value: 'announcing' } });
    add('Add Reaction', 'Counter');
    expect(screen.getByText(/Physical attack announced, 15% of max HP or more/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Value/), { target: { value: '25' } });
    await save();

    expect(createTemplate).toHaveBeenCalledWith(
      'New Template',
      [{ sortOrder: 0, actionId: 'light_attack', aim: 'announcing' }],
      [{ actionId: 'counter', condition: { type: 'physical_announced', threshold: 25 } }],
    );
  });

  it('leaves out reactions and targets if the server does not know them', async () => {
    getActiveTemplate.mockResolvedValue({ data: { slots: [] } });
    await openNewTemplate();
    add('Add Action', 'Light Attack');
    fireEvent.click(screen.getByText('Light Attack'));

    expect(screen.queryByLabelText('Target')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add Reaction' })).toBeNull();
    await save();
    expect(createTemplate).toHaveBeenCalledWith('New Template', [{ sortOrder: 0, actionId: 'light_attack' }], undefined);
  });

  it('takes five reactions', async () => {
    await openNewTemplate();
    for (let i = 0; i < 5; i++) add('Add Reaction', 'Counter');

    expect(screen.getByText('Reactions (5/5)')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add Reaction' }).disabled).toBe(true);
  });

  it('asks for the effect of a condition before it saves', async () => {
    await openNewTemplate();
    add('Add Action', 'Light Attack');
    add('Add Reaction', 'Counter');
    fireEvent.change(screen.getByLabelText('Condition'), { target: { value: 'has_debuff' } });
    await save();
    expect(screen.getByText('Select the effect of every buff and debuff condition')).toBeTruthy();
    expect(createTemplate).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Value/), { target: { value: 'Poison' } });
    await save();
    expect(createTemplate).toHaveBeenCalledOnce();
  });
});
