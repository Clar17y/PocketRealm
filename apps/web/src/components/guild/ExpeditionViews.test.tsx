import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORIGINAL_GAME_NUMBERS, type ExpeditionData } from '@pocketrealm/shared';
import { IdleView, RecruitingView } from './ExpeditionViews';

vi.mock('@/hooks/useGameNumbers', () => ({
  useGameNumbers: () => ({ ...ORIGINAL_GAME_NUMBERS, 'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1': 15 }),
}));

const recruiting = {
  tier: 1, attemptNumber: 1, attemptLogs: [], participantCount: 0, totalRooms: 3, nextRoundAt: null,
} as unknown as ExpeditionData;

function renderRecruitingView(characterLevel: number) {
  render(
    <RecruitingView
      expedition={recruiting}
      members={[]}
      playerId="player-1"
      characterLevel={characterLevel}
      actionLoading={false}
      isOfficer={false}
      onSignup={vi.fn()}
      onForceStart={vi.fn()}
      onAbandon={vi.fn()}
      onExpired={vi.fn()}
    />,
  );
}

describe('raid level that the server uses now', () => {
  afterEach(cleanup);

  it('is shown for each tier before a launch', () => {
    render(
      <IdleView isOfficer characterLevel={14} actionLoading={false} onLaunch={vi.fn()} cooldowns={null} />,
    );

    const levels = screen.getAllByText('Level Req:').map((label) => label.nextElementSibling?.textContent);
    expect(levels).toEqual(['15', '16', '23']);
  });

  it('closes the sign-up below that level and opens it from there on', () => {
    renderRecruitingView(14);
    expect(screen.getByRole('button', { name: 'Level 15 Required' })).toHaveProperty('disabled', true);
    cleanup();

    renderRecruitingView(15);
    expect(screen.getByRole('button', { name: 'Sign Up' })).toHaveProperty('disabled', false);
  });
});
