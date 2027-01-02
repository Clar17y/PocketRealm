import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CraftOrderResponse } from '@/lib/api';
import { Crafting } from './Crafting';

vi.mock('@/hooks/useNpcDialogue', () => ({
  useNpcDialogue: () => ({
    dialogueEvent: null,
    triggerDialogueEvent: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const baseRecipe = {
  icon: '?',
  isAdvanced: false,
  isDiscovered: true,
  discoveryHint: null,
  soulbound: false,
  stackable: true,
  resultQuantity: 1,
  requiredLevel: 1,
  turnCost: 2,
  xpReward: 5,
  baseStats: {},
  materials: [],
  rarity: 'common' as const,
};

type CraftingProps = React.ComponentProps<typeof Crafting>;

function renderCrafting(recipes: CraftingProps['recipes'], props: Partial<CraftingProps> = {}) {
  render(
    <Crafting
      skillName="Alchemy"
      skillLevel={10}
      xpRate={100}
      recipes={recipes}
      onCraft={vi.fn()}
      activityLog={[]}
      zoneCraftingLevel={null}
      zoneName={null}
      showNpcDialogue={false}
      {...props}
    />,
  );
}

const bow: CraftingProps['recipes'][number] = {
  ...baseRecipe,
  id: 'bow',
  name: 'Oak Bow',
  stackable: false,
  turnCost: 15,
  baseStats: { rangedPower: 10 },
  materials: [{ name: 'Oak Plank', icon: '?', required: 2, owned: 900 }],
  orderTerms: {
    craft: { skillLevel: 10, requiredLevel: 5, luckStat: 10, itemType: 'weapon' },
    forgeLuck: 10,
    craftTurns: 15,
  },
};

const orderResult: CraftOrderResponse = {
  logId: 'log',
  turns: { previousTurns: 20_000, spent: 4200, currentTurns: 15_800, lastRegenAt: '', timeToCapMs: null },
  crafted: { recipeId: 'bow', resultTemplateId: 'bow', quantity: 94, craftedItemIds: ['1', '2'] },
  craftedItemDetails: [
    { id: '1', isCrit: true, rarity: 'epic', bonusStats: { rangedPower: 12, luck: 3 } },
    { id: '2', isCrit: false, rarity: 'common' },
  ],
  order: {
    rarity: 'epic', pieces: 1, finished: 1, end: 'done',
    crafted: { common: 90, uncommon: 4 }, forged: { common: 44, uncommon: 15, rare: 2 }, worked: { common: 27, uncommon: 5, rare: 1 },
  },
} as Partial<CraftOrderResponse> as CraftOrderResponse;

const getOrders = (onOrder = vi.fn(async () => ({ data: orderResult }))) =>
  ({ offer: { maxCrafts: 1000, maxPieces: 10, guildLuck: 0 }, turns: 20_000, onOrder }) satisfies CraftingProps['orders'];
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('Crafting', () => {
  it('displays potion effects instead of empty base stats', () => {
    renderCrafting([
      {
        ...baseRecipe,
        id: 'minor-health',
        name: 'Minor Health Potion',
        consumableEffect: { type: 'heal_flat', value: 50 },
      },
      {
        ...baseRecipe,
        id: 'stamina',
        name: 'Stamina Potion',
        consumableEffect: { type: 'restore_stamina', value: 30 },
      },
      {
        ...baseRecipe,
        id: 'mana',
        name: 'Mana Potion',
        consumableEffect: { type: 'restore_mana', value: 20 },
      },
      {
        ...baseRecipe,
        id: 'cleanse',
        name: 'Cleansing Potion',
        consumableEffect: { type: 'cleanse_magic_dot' },
      },
      {
        ...baseRecipe,
        id: 'cleanse-all',
        name: 'Purifying Potion',
        consumableEffect: { type: 'cleanse_magic_dot', value: 0 },
      },
      {
        ...baseRecipe,
        id: 'resist',
        name: 'Resist Potion',
        consumableEffect: { type: 'buff_defence', value: 15, duration: 5 },
      },
      {
        ...baseRecipe,
        id: 'power',
        name: 'Elixir of Power',
        consumableEffect: { type: 'buff_attack', value: 0.25, duration: 5 },
      },
    ]);

    expect(screen.getByText('Effect')).toBeTruthy();
    expect(screen.getByText('Restores 50 HP')).toBeTruthy();
    expect(screen.queryByText('No base stats')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Stamina Potion/i }));

    expect(screen.getByText('Restores 30 stamina')).toBeTruthy();
    expect(screen.queryByText('No base stats')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Mana Potion/i }));

    expect(screen.getByText('Restores 20 mana')).toBeTruthy();
    expect(screen.queryByText('No base stats')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Cleansing Potion/i }));

    expect(screen.getByText('Cleanses 1 magic DoT')).toBeTruthy();
    expect(screen.queryByText('No base stats')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Purifying Potion/i }));

    expect(screen.getByText('Cleanses all magic DoTs')).toBeTruthy();
    expect(screen.queryByText('No base stats')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Resist Potion/i }));

    expect(screen.getByText('Increases defence and magic defence by 15 for 5 rounds')).toBeTruthy();
    expect(screen.queryByText('No base stats')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Elixir of Power/i }));

    expect(screen.getByText('Increases attack by 25% for 5 rounds')).toBeTruthy();
    expect(screen.queryByText('No base stats')).toBeNull();
  });

  it('keeps base stats for non-consumable recipes', () => {
    renderCrafting([
      {
        ...baseRecipe,
        id: 'iron-sword',
        name: 'Iron Sword',
        stackable: false,
        baseStats: { attack: 8 },
      },
    ]);

    expect(screen.getByText('Base Stats')).toBeTruthy();
    expect(screen.getByText('Attack')).toBeTruthy();
    expect(screen.getByText('+8')).toBeTruthy();
    expect(screen.queryByText('Effect')).toBeNull();
  });

  it('orders a piece and shows what came out', async () => {
    const orders = getOrders();
    renderCrafting([bow], { orders, availableSlots: 20 });

    click('Order');
    expect(screen.getByRole('dialog', { name: 'Order Oak Bow' })).toBeTruthy();
    click(/^1\d\d 75%$/);
    click('Stash');
    click('Order epic');

    expect(await screen.findByText('1 of 1 epic done')).toBeTruthy();
    expect(orders.onOrder).toHaveBeenCalledExactlyOnceWith({
      recipeId: 'bow', rarity: 'epic', pieces: 1, maxCrafts: expect.any(Number), destination: 'stash',
    });
    expect(screen.getByText(/94 crafts and 61 forgings took 4,200 turns/).textContent).toContain('in your stash');
    expect(screen.getByText('+12 Ranged Power, +3 Luck')).toBeTruthy();
    click('Order again');
    expect(screen.getByRole('button', { name: 'Order epic' })).toBeTruthy();
  });

  it('says in the window what an order still needs, and why it failed', async () => {
    const orders = getOrders(vi.fn(async () => ({ error: { message: 'Another season has begun.', code: 'X' } })));
    renderCrafting([bow], { orders, availableSlots: 3 });

    click('Order');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Needs 4 free backpack slots' }).disabled).toBe(true);
    click('Rare');
    click('Order rare');

    expect((await screen.findByRole('alert')).textContent).toBe('Another season has begun.');
  });

  it('takes an order as soon as the turns are enough for one craft', () => {
    renderCrafting([bow], { orders: { ...getOrders(), turns: 15 }, availableSlots: 20 });
    click('Order');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Order epic' }).disabled).toBe(false);
    cleanup();

    renderCrafting([bow], { orders: { ...getOrders(), turns: 14 }, availableSlots: 20 });
    click('Order');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Not enough turns' }).disabled).toBe(true);
  });

  it('crafts into the stash when the backpack is full', () => {
    const onCraft = vi.fn();
    renderCrafting([bow], { orders: getOrders(), onCraft, backpackFull: true, availableSlots: 0 });

    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Backpack Full' }).disabled).toBe(true);
    click('To backpack');
    click('Max (50)');
    click('Craft 50x Oak Bow');

    expect(onCraft).toHaveBeenCalledWith('bow', 50, 'stash');
  });

  it('offers neither orders nor the stash if the server does not know them', () => {
    renderCrafting([bow], { availableSlots: 20 });

    expect(screen.queryByRole('button', { name: 'Order' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'To backpack' })).toBeNull();
    expect(screen.getByText('Quantity')).toBeTruthy();
  });
});
