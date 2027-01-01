import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ItemStats } from '@pocketrealm/shared';

vi.mock('@/hooks/useNpcDialogue', () => ({
  useNpcDialogue: () => ({ dialogueEvent: 'greeting', triggerDialogueEvent: vi.fn() }),
}));
vi.mock('@/components/common/NpcDialogueBanner', () => ({ NpcDialogueBanner: () => null }));
vi.mock('@/components/common/ForgeTutorial', () => ({ ForgeTutorial: () => null }));

import { Forge } from './Forge';

const piece = (id: string, slot: string, requiredLevel: number, weightClass: string | null, baseStats: ItemStats) => ({
  id,
  templateId: id,
  name: id,
  rarity: 'common' as const,
  type: slot === 'main_hand' ? 'weapon' : 'armor',
  equippedSlot: null,
  recipeSkillLevel: null,
  recipeRequiredLevel: null,
  slot,
  requiredLevel,
  weightClass,
  baseStats,
});

const renderForge = (...items: ReturnType<typeof piece>[]) => render(
  <Forge items={items} equippedLuck={0} activityLog={[]} onUpgrade={vi.fn()} onReroll={vi.fn()} zoneCraftingLevel={1} />,
);
const possibleBonuses = () => screen.getByText(/^Possible bonuses:/).textContent;

afterEach(cleanup);

describe('possible bonuses on the forge screen', () => {
  it('names every bonus of the selected piece with its size', () => {
    renderForge(piece('Long Bow', 'main_hand', 12, null, { rangedPower: 20, accuracy: 4 }));

    expect(possibleBonuses()).toBe(
      'Possible bonuses: Ranged Power +1 to 2, Crit Chance +2% to 4%, Crit Damage +15% to 25%, Accuracy +1 to 2. '
        + 'Each comes once before any comes twice.',
    );
  });

  it('follows the piece that is chosen', () => {
    renderForge(
      piece('Long Bow', 'main_hand', 12, null, { rangedPower: 20, accuracy: 4 }),
      piece('Plain Ring', 'ring', 20, null, { luck: 3 }),
    );

    fireEvent.click(screen.getByRole('button', { name: /Plain Ring/ }));

    expect(possibleBonuses()).not.toContain('Ranged Power');
    expect(possibleBonuses()).toContain('Luck +');
  });
});
