import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { FriendProfileModal } from './FriendProfileModal';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({ ...ORIGINAL_GAME_NUMBERS, 'SPAR_CONSTANTS.TURN_COST': 120 }),
}));

vi.mock('@/lib/api', () => ({
  getFriendProfile: vi.fn().mockResolvedValue({
    data: { profile: { playerId: 'p2', username: 'Friend', characterLevel: 12, isOnline: true, equipment: [] } },
  }),
  unfriend: vi.fn(),
  blockPlayer: vi.fn(),
}));

describe('FriendProfileModal', () => {
  afterEach(cleanup);

  it('shows the cost of a spar that the server uses now', async () => {
    render(
      <FriendProfileModal
        friendshipId="f1"
        onClose={vi.fn()}
        onSpar={vi.fn()}
        onSendMail={vi.fn()}
        onUnfriend={vi.fn()}
        onBlock={vi.fn()}
      />,
    );

    expect(await screen.findByText('Spar (120 turns)')).toBeTruthy();
  });
});
