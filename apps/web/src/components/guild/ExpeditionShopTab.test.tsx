import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpeditionShopItem } from '@pocketrealm/shared';
import { ExpeditionShopTab } from './ExpeditionShopTab';

const apiMocks = vi.hoisted(() => ({
  getExpeditionShop: vi.fn(),
  purchaseExpeditionItem: vi.fn(),
}));

vi.mock('@/lib/api/expedition', () => apiMocks);

const helm: ExpeditionShopItem = {
  id: 'vanguard_head', setId: 'vanguard', name: 'Vanguard Helm', slot: 'head', tokenCost: 80,
  stats: { armor: 12, health: 30 }, setBonus2pc: 'More health', setBonus4pc: 'A taunt',
};
const vest: ExpeditionShopItem = {
  id: 'sharpshooter_chest', setId: 'sharpshooter', name: 'Sharpshooter Vest', slot: 'chest', tokenCost: 120,
  stats: { accuracy: 12, critChance: 0.05, critDamage: 0.08 }, setBonus2pc: '', setBonus4pc: '',
};

describe('ExpeditionShopTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.getExpeditionShop.mockResolvedValue({ data: { items: [helm, vest], tokens: 100 } });
    apiMocks.purchaseExpeditionItem.mockResolvedValue({ data: {} });
  });

  afterEach(cleanup);

  it('shows the stats that an item gives, and where the set bonuses count', async () => {
    render(<ExpeditionShopTab />);

    expect(await screen.findByText('+12 Armor, +30 Health')).toBeTruthy();
    expect(screen.getByText('+12 Accuracy, +5% Crit Chance, +8% Crit Damage')).toBeTruthy();
    expect(screen.getByText('More health')).toBeTruthy();
    expect(screen.getByText('A taunt')).toBeTruthy();
    expect(screen.getByText(/The set bonuses count in expeditions only/)).toBeTruthy();
  });

  it('sells only what the tokens pay for, and loads the shop again after a purchase', async () => {
    const onPurchased = vi.fn();
    render(<ExpeditionShopTab onPurchased={onPurchased} />);

    expect(await screen.findByRole('button', { name: 'Not enough tokens' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Purchase' }));

    await waitFor(() => expect(onPurchased).toHaveBeenCalled());
    expect(apiMocks.purchaseExpeditionItem).toHaveBeenCalledWith('vanguard_head');
    expect(apiMocks.getExpeditionShop).toHaveBeenCalledTimes(2);
  });
});
