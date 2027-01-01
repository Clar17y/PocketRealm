import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TUTORIAL_SKIPPED,
  TUTORIAL_STEP_COMBAT,
  TUTORIAL_STEP_EQUIP,
  TUTORIAL_STEP_STARTER_WEAPON,
  TUTORIAL_STEP_WELCOME,
} from '@/lib/tutorial';

const {
  pushMock,
  logoutMock,
  refreshPlayerMock,
  storeTokensMock,
  loadAllMock,
  setActiveScreenMock,
  useAuthMock,
  useGameControllerMock,
  joinSeasonMock,
  switchPlayerMock,
  getCharactersMock,
  getSeasonArchivesMock,
  getActiveSeasonMock,
  createSupportTicketMock,
  refreshGuildChatMock,
  gameScreenRendererPropsMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  logoutMock: vi.fn(),
  refreshPlayerMock: vi.fn(),
  storeTokensMock: vi.fn(),
  loadAllMock: vi.fn(),
  setActiveScreenMock: vi.fn(),
  useAuthMock: vi.fn(),
  useGameControllerMock: vi.fn(),
  joinSeasonMock: vi.fn(),
  switchPlayerMock: vi.fn(),
  getCharactersMock: vi.fn(),
  getSeasonArchivesMock: vi.fn(),
  getActiveSeasonMock: vi.fn(),
  createSupportTicketMock: vi.fn(),
  refreshGuildChatMock: vi.fn(),
  gameScreenRendererPropsMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: useAuthMock,
}));

vi.mock('./useGameController', () => ({
  useGameController: useGameControllerMock,
}));

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return {
    ...actual,
    getCharacters: getCharactersMock,
    getSeasonArchives: getSeasonArchivesMock,
    getActiveSeason: getActiveSeasonMock,
    joinSeason: joinSeasonMock,
    switchPlayer: switchPlayerMock,
    createSupportTicket: createSupportTicketMock,
  };
});

vi.mock('@/lib/supportLinks', () => ({
  WIKI_URL: '/wiki',
  DISCORD_INVITE_URL: 'https://discord.gg/pocketrealm',
  KNOWN_ISSUES_URL: 'https://status.pocketrealm.example/issues',
  hasDiscordInvite: () => true,
}));

vi.mock('@/lib/assets', () => ({
  screenBackgroundSrc: vi.fn(() => undefined),
  zoneImageSrc: vi.fn(() => undefined),
}));

vi.mock('@pocketrealm/game-engine', () => ({
  calculateEfficiency: vi.fn(() => 1),
}));

vi.mock('@/components/AppShell', () => ({
  AppShell: ({
    children,
    discordUrl,
    knownIssuesUrl,
    onReportBug,
  }: {
    children: React.ReactNode;
    discordUrl?: string;
    knownIssuesUrl?: string;
    onReportBug?: () => void;
  }) => (
    <div>
      <header>
        <a href="/wiki">Wiki</a>
        {discordUrl && <a href={discordUrl}>Discord</a>}
        {knownIssuesUrl && <a href={knownIssuesUrl}>Known Issues</a>}
        {onReportBug && <button onClick={onReportBug}>Report Bug</button>}
      </header>
      {children}
    </div>
  ),
}));

vi.mock('@/components/common/JoinSeasonBanner', () => ({
  JoinSeasonBanner: ({ suggestedUsername, onJoin }: { suggestedUsername: string; onJoin: (username: string) => void }) => (
    <button onClick={() => onJoin(suggestedUsername)}>Join Season</button>
  ),
}));

vi.mock('./GameScreenRenderer', () => ({
  GameScreenRenderer: ({
    onSwitchPlayer,
    realmLabel,
    onGuildMembershipChange,
  }: {
    onSwitchPlayer: (playerId: string) => void;
    realmLabel: string;
    onGuildMembershipChange?: () => void;
  }) => {
    gameScreenRendererPropsMock({ onSwitchPlayer, realmLabel, onGuildMembershipChange });
    return (
      <div>
        <div>Realm: {realmLabel}</div>
        <button onClick={() => onSwitchPlayer('season-player')}>Switch Character</button>
      </div>
    );
  },
}));

vi.mock('@/components/common/ChangelogModal', () => ({ ChangelogModal: () => <div data-testid="changelog-modal" /> }));
vi.mock('@/components/common/ConfirmModal', () => ({ ConfirmModal: () => null }));
vi.mock('@/components/common/LootPicker', () => ({ LootPicker: () => null }));
vi.mock('@/components/common/LootReveal', () => ({ LootReveal: () => null }));
vi.mock('@/components/common/XpRateTutorial', () => ({ XpRateTutorial: () => null }));
vi.mock('@/components/common/ErrorBoundary', () => ({ ErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/BottomNav', () => ({ BottomNav: () => null }));
vi.mock('@/components/common/SubNav', () => ({
  SubNav: ({ tabs, ariaLabel = 'Navigation tabs' }: {
    tabs: Array<{ id: string; label: string }>;
    ariaLabel?: string;
  }) => (
    <nav aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <span key={tab.id}>{tab.label}</span>
      ))}
    </nav>
  ),
}));
vi.mock('@/components/AchievementToast', () => ({ AchievementToast: () => null }));
vi.mock('@/components/QuestToast', () => ({ QuestToast: () => null }));
vi.mock('@/components/ForgeResultToast', () => ({ ForgeResultToast: () => null }));
vi.mock('@/components/RateLimitToast', () => ({ RateLimitToast: () => null }));
vi.mock('@/components/ErrorToast', () => ({ ErrorToast: () => null }));
vi.mock('@/components/common/ConnectionBanner', () => ({ ConnectionBanner: () => null }));
vi.mock('@/components/TutorialBanner', () => ({ TutorialBanner: () => null }));
vi.mock('@/components/VerificationBanner', () => ({ VerificationBanner: () => <div data-testid="verification-banner" /> }));
vi.mock('@/components/TutorialDialog', async () => {
  const { TUTORIAL_STEPS } = await vi.importActual<typeof import('@/lib/tutorial')>('@/lib/tutorial');

  return {
    TutorialDialog: ({ tutorialStep, disabled }: { tutorialStep: number; disabled?: boolean }) => (
      TUTORIAL_STEPS[tutorialStep]?.dialog
        ? <div data-testid="tutorial-dialog" data-disabled={disabled ? 'true' : 'false'} hidden={disabled} />
        : null
    ),
  };
});
vi.mock('@/components/StarterWeaponPopup', () => ({ StarterWeaponPopup: () => <div data-testid="starter-weapon-popup" /> }));
vi.mock('@/components/ChatPanel', () => ({ ChatPanel: () => null }));

vi.mock('./hooks/useRateLimitToast', () => ({
  useRateLimitToast: vi.fn(),
}));

vi.mock('./hooks/useErrorToast', () => ({
  useErrorToast: vi.fn(),
}));

vi.mock('@/hooks/usePushNotifications', () => ({
  usePushNotifications: () => ({
    state: 'unsubscribed',
    toggle: vi.fn(),
  }),
}));

vi.mock('@/hooks/useChat', () => ({
  useChat: () => ({
    isOpen: false,
    toggleChat: vi.fn(),
    activeChannel: 'world',
    setActiveChannel: vi.fn(),
    worldMessages: [],
    globalActivityMessages: [],
    zoneMessages: [],
    guildMessages: [],
    casinoMessages: [],
    presence: { worldOnline: 0, zoneOnline: {}, casinoOnline: 0 },
    unreadWorld: 0,
    unreadZone: 0,
    unreadGuild: 0,
    unreadCasino: 0,
    guildChatLabel: null,
    refreshGuildChat: refreshGuildChatMock,
    casinoActive: false,
    sendMessage: vi.fn(),
    rateLimitError: null,
    pinnedWorld: null,
    pinnedZone: null,
    pinnedGuild: null,
    joinCasino: vi.fn(),
    leaveCasino: vi.fn(),
    injectCasinoSystemMessage: vi.fn(),
  }),
}));

vi.mock('@/hooks/useCasinoSocket', () => ({
  useCasinoSocket: () => ({
    dealerMessages: [],
  }),
}));

import GamePage from './page';

afterEach(() => {
  cleanup();
});

function createGameControllerState() {
  return {
    activeScreen: 'home',
    setActiveScreen: setActiveScreenMock,
    handleNavigate: vi.fn(),
    handleBottomNavNavigate: vi.fn(),
    getActiveTab: vi.fn(() => 'home'),
    turns: 100,
    skills: [],
    equipment: [],
    activeCraftingSkill: 'weaponsmithing',
    pvpNotificationCount: 0,
    incomingFriendRequestCount: 0,
    mailUnreadCount: 0,
    playbackActive: false,
    currentZone: { id: 'zone-town', name: 'Starter Town', zoneType: 'town' },
    activeZoneId: 'zone-town',
    busyAction: null,
    slowAction: false,
    actionError: null,
    hpState: { currentHp: 100, maxHp: 100, regenPerSecond: 1, isRecovering: false, recoveryCost: null },
    tutorialStep: 999,
    skipTutorial: vi.fn(),
    advanceTutorial: vi.fn(),
    handleClaimStarterWeapon: vi.fn(),
    showChangelog: false,
    dismissChangelog: vi.fn(),
    openChangelog: vi.fn(),
    achievementUnclaimedCount: 0,
    quests: [],
    pendingLootSession: null,
    handleClaimLoot: vi.fn(),
    handleDismissLoot: vi.fn(),
    handleReopenLoot: vi.fn(),
    confirmAbandonLoot: false,
    abandonLootAndTravel: vi.fn(),
    cancelAbandonLoot: vi.fn(),
    lootRevealItems: null,
    handleDismissLootReveal: vi.fn(),
    inventoryCapacity: 24,
    inventoryUsedSlots: 0,
    isOffline: false,
    loadAchievements: vi.fn(),
    loadQuests: vi.fn(),
    loadAll: loadAllMock,
  };
}

function getSubnavText() {
  return screen.getByRole('navigation', { name: 'Navigation tabs' }).textContent ?? '';
}

describe('GamePage realm switching', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    useAuthMock.mockReturnValue({
      player: {
        id: 'permanent-player',
        username: 'Rook',
        email: 'rook@example.com',
        role: 'player',
        emailVerified: true,
        isPremium: false,
        premiumExpiresAt: null,
        seasonId: null,
      },
      isLoading: false,
      isAuthenticated: true,
      logout: logoutMock,
      refreshPlayer: refreshPlayerMock.mockResolvedValue(undefined),
      storeTokens: storeTokensMock,
    });

    useGameControllerMock.mockReturnValue(createGameControllerState());

    getSeasonArchivesMock.mockResolvedValue({ data: { archives: [] } });
    getCharactersMock.mockResolvedValue({
      data: {
        characters: [
          {
            id: 'permanent-player',
            username: 'Rook',
            characterLevel: 12,
            seasonId: null,
            seasonName: null,
            seasonStatus: null,
            seasonEndsAt: null,
          },
        ],
      },
    });
    getActiveSeasonMock.mockResolvedValue({
      data: {
        season: {
          id: 'season-1',
          name: 'Season 1',
          status: 'active',
          endsAt: '2026-05-01T00:00:00.000Z',
        },
      },
    });

    joinSeasonMock.mockResolvedValue({
      data: {
        accessToken: 'season-access',
        refreshToken: 'season-refresh',
      },
    });
    switchPlayerMock.mockResolvedValue({
      data: {
        accessToken: 'switch-access',
        refreshToken: 'switch-refresh',
      },
    });
    loadAllMock.mockResolvedValue(undefined);
  });

  it('reloads the game controller after joining a season', async () => {
    render(<GamePage />);

    expect(await screen.findByText('Realm: Preseason')).toBeTruthy();

    fireEvent.click(await screen.findByRole('button', { name: 'Join Season' }));

    await waitFor(() => {
      expect(storeTokensMock).toHaveBeenCalledWith('season-access', 'season-refresh');
      expect(refreshPlayerMock).toHaveBeenCalled();
      expect(loadAllMock).toHaveBeenCalled();
      expect(setActiveScreenMock).toHaveBeenCalledWith('home');
    });
  });

  it('reloads the game controller after switching characters', async () => {
    render(<GamePage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Switch Character' }));

    await waitFor(() => {
      expect(storeTokensMock).toHaveBeenCalledWith('switch-access', 'switch-refresh');
      expect(refreshPlayerMock).toHaveBeenCalled();
      expect(loadAllMock).toHaveBeenCalled();
    });
  });

  it('passes guild chat refresh to game screens for guild membership changes', async () => {
    render(<GamePage />);

    await screen.findByText('Realm: Preseason');

    expect(gameScreenRendererPropsMock).toHaveBeenCalledWith(expect.objectContaining({
      onGuildMembershipChange: refreshGuildChatMock,
    }));
  });

  it('renders in-game support links and submits a report with the active screen', async () => {
    createSupportTicketMock.mockResolvedValue({
      data: {
        ticket: {
          publicId: 'SUP-9',
          status: 'new',
        },
      },
    });
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      activeScreen: 'forge',
      getActiveTab: vi.fn(() => 'explore'),
    });

    render(<GamePage />);

    expect(screen.getByRole('link', { name: 'Wiki' }).getAttribute('href')).toBe('/wiki');
    expect(screen.getByRole('link', { name: 'Discord' }).getAttribute('href')).toBe('https://discord.gg/pocketrealm');
    expect(screen.getByRole('link', { name: 'Known Issues' }).getAttribute('href')).toBe('https://status.pocketrealm.example/issues');

    fireEvent.click(screen.getByRole('button', { name: 'Report Bug' }));
    fireEvent.change(screen.getByLabelText(/title/i), {
      target: { value: 'Forge result did not update' },
    });
    fireEvent.change(screen.getByLabelText(/what happened/i), {
      target: { value: 'The result modal showed, but inventory stayed stale.' },
    });
    fireEvent.change(screen.getByLabelText(/steps/i), {
      target: { value: 'Open forge, upgrade an item, close result.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /send report/i }));

    await waitFor(() => {
      expect(createSupportTicketMock).toHaveBeenCalledWith(expect.objectContaining({
        category: 'bug',
        title: 'Forge result did not update',
        description: 'The result modal showed, but inventory stayed stale.',
        reproductionSteps: 'Open forge, upgrade an item, close result.',
        screen: 'forge',
      }));
    });
    expect(await screen.findByText(/report sup-9 created/i)).toBeTruthy();
  });

  it('keeps Stripe checkout return params after applying the settings deep link', async () => {
    window.history.replaceState(
      {},
      '',
      '/game?screen=settings&support=success&session_id=cs_test_123',
    );

    render(<GamePage />);

    await waitFor(() => expect(setActiveScreenMock).toHaveBeenCalledWith('settings'));
    expect(window.location.pathname).toBe('/game');
    expect(window.location.search).toContain('support=success');
    expect(window.location.search).toContain('session_id=cs_test_123');
    expect(window.location.search).not.toContain('screen=settings');
  });

  it('suppresses the changelog while the tutorial is active', () => {
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      tutorialStep: 0,
      showChangelog: true,
    });

    render(<GamePage />);

    expect(screen.queryByTestId('changelog-modal')).toBeNull();
  });

  it.each([
    TUTORIAL_STEP_WELCOME,
    TUTORIAL_STEP_STARTER_WEAPON,
  ])('shows the starter weapon popup without a duplicate tutorial dialog (step %i)', (tutorialStep) => {
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      tutorialStep,
    });

    render(<GamePage />);

    expect(screen.getByTestId('starter-weapon-popup')).toBeTruthy();
    expect(screen.queryByTestId('tutorial-dialog')).toBeNull();
  });

  it.each([
    { title: 'keeps banners and tabs away from the first fight', tutorialStep: TUTORIAL_STEP_COMBAT, shown: false },
    { title: 'shows banners and tabs after the first fight', tutorialStep: TUTORIAL_STEP_EQUIP, shown: true },
    { title: 'shows banners and tabs without the tutorial', tutorialStep: TUTORIAL_SKIPPED, shown: true },
  ])('$title', async ({ tutorialStep, shown }) => {
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      activeScreen: 'combat',
      getActiveTab: vi.fn(() => 'combat'),
      tutorialStep,
    });

    render(<GamePage />);
    await screen.findByText('Realm: Preseason');
    await waitFor(() => expect(getActiveSeasonMock).toHaveBeenCalled());

    expect(screen.queryByTestId('verification-banner') !== null).toBe(shown);
    expect(screen.queryByRole('navigation', { name: 'Navigation tabs' }) !== null).toBe(shown);
    expect((await screen.findAllByRole('button')).some((button) => button.textContent === 'Join Season')).toBe(shown);
  });

  it('delays tutorial dialogs while a blocking modal is active', () => {
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      tutorialStep: TUTORIAL_STEP_EQUIP,
      confirmAbandonLoot: true,
    });

    render(<GamePage />);

    expect(screen.getByTestId('tutorial-dialog').getAttribute('data-disabled')).toBe('true');
  });

  it('delays the starter weapon popup while a blocking modal is active', () => {
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      tutorialStep: TUTORIAL_STEP_WELCOME,
      lootRevealItems: [{ name: 'Copper Ore', rarity: 'common', quantity: 1 }],
    });

    render(<GamePage />);

    expect(screen.queryByTestId('starter-weapon-popup')).toBeNull();
  });

  it('shows the changelog after the tutorial is complete', () => {
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      tutorialStep: 999,
      showChangelog: true,
    });

    render(<GamePage />);

    expect(screen.getByTestId('changelog-modal')).toBeTruthy();
  });

  it('groups dashboard screens under Home without moved destination labels', () => {
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      activeScreen: 'home',
      getActiveTab: vi.fn(() => 'home'),
    });

    render(<GamePage />);

    const subnavText = getSubnavText();
    expect(subnavText).toContain('Dashboard');
    expect(subnavText).toContain('Quests');
    expect(subnavText).toContain('Achievements');
    expect(subnavText).toContain('Rankings');
    expect(subnavText).not.toContain('Skills');
    expect(subnavText).not.toContain('Bestiary');
    expect(subnavText).not.toContain('Events');
  });

  it('groups moved destination labels under Explore, Inventory, and Combat', () => {
    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      activeScreen: 'zones',
      getActiveTab: vi.fn(() => 'explore'),
    });
    const { rerender } = render(<GamePage />);
    expect(getSubnavText()).toContain('Events');
    expect(getSubnavText()).toContain('Training');
    expect(getSubnavText()).toContain('Casino');

    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      activeScreen: 'inventory',
      getActiveTab: vi.fn(() => 'inventory'),
    });
    rerender(<GamePage />);
    expect(getSubnavText()).toContain('Skills');

    useGameControllerMock.mockReturnValue({
      ...createGameControllerState(),
      activeScreen: 'combat',
      getActiveTab: vi.fn(() => 'combat'),
    });
    rerender(<GamePage />);
    expect(getSubnavText()).toContain('Dungeon');
    expect(getSubnavText()).toContain('Bestiary');
  });
});
