import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/screens/GuildScreen', () => ({
  GuildScreen: (props: { onItemPurchased?: () => void }) => <button onClick={props.onItemPurchased}>Item Purchased</button>,
}));

import type { GameControllerState } from './gameScreenRenderer.types';
import { GuildScreenRenderer } from './socialScreenRenderers';

describe('GuildScreenRenderer', () => {
  afterEach(cleanup);

  it('loads the inventory again after a purchase in the expedition shop', () => {
    const refreshInventory = vi.fn().mockResolvedValue(true);
    const gc = { refreshInventory, characterProgression: { characterLevel: 12 } } as unknown as GameControllerState;

    render(<GuildScreenRenderer gc={gc} player={null} deepLinkTab={null} setExpeditionContext={vi.fn()} onGuildMembershipChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Item Purchased' }));

    expect(refreshInventory).toHaveBeenCalledTimes(1);
  });
});
