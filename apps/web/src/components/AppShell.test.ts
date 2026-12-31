import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CharacterSummary } from '@/lib/api';
import { AppShell } from './AppShell';

vi.mock('@/components/ZoneBackground', () => ({
  ZoneBackground: () => null,
}));

vi.mock('@/components/BackendSwitch', () => ({
  BackendSwitch: () => 'Backend switch',
}));

vi.mock('next/image', () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => React.createElement('img', props),
}));

vi.mock('@/lib/assets', () => ({
  uiIconSrc: vi.fn(() => '/turn-icon.webp'),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AppShell', () => {
  it('shows the backend switch in the header', () => {
    render(React.createElement(AppShell, { children: 'Child' }));

    expect(screen.getByRole('banner').textContent).toContain('Backend switch');
  });

  it('renders a dedicated settings cog, calls onSettings when clicked, and keeps settings out of the username dropdown', () => {
    const onSettings = vi.fn();

    render(
      React.createElement(
        AppShell,
        {
          turns: 42,
          username: 'Rook',
          mailUnreadCount: 3,
          onMailClick: vi.fn(),
          onSettings,
          onLogout: vi.fn(),
          onWhatsNew: vi.fn(),
        },
        React.createElement('div', null, 'Child'),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));
    expect(onSettings).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Rook/i }));

    expect(screen.queryByRole('menuitem', { name: 'Settings' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: "What's New" })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Logout' })).toBeTruthy();
  });

  it('shows the username as plain text when only onSettings is provided', () => {
    render(
      React.createElement(
        AppShell,
        {
          username: 'Rook',
          onSettings: vi.fn(),
        },
        React.createElement('div', null, 'Child'),
      ),
    );

    expect(screen.getByText('Rook')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Rook/i })).toBeNull();
  });

  it('uses a wider content frame on desktop viewports', () => {
    const { container } = render(
      React.createElement(
        AppShell,
        { username: 'Rook', onSettings: vi.fn() },
        React.createElement('div', null, 'Child'),
      ),
    );

    const mainClassName = container.querySelector('main')?.className;

    expect(mainClassName).toContain('lg:max-w-5xl');
    expect(mainClassName).toContain('pb-[calc(var(--rpg-bottom-nav-offset)_+_1.5rem)]');
    expect(mainClassName).toContain('var(--rpg-bottom-nav-offset)');
    expect(mainClassName).not.toContain('pb-[calc(var(--rpg-bottom-nav-offset)+1.5rem)]');
  });

  it('closes the username dropdown before opening settings from the cog', () => {
    const onSettings = vi.fn();

    render(
      React.createElement(
        AppShell,
        {
          username: 'Rook',
          onSettings,
          onLogout: vi.fn(),
          onWhatsNew: vi.fn(),
        },
        React.createElement('div', null, 'Child'),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /Rook/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }));

    expect(onSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes the username dropdown before opening mail from the header button', () => {
    const onMailClick = vi.fn();

    render(
      React.createElement(
        AppShell,
        {
          username: 'Rook',
          mailUnreadCount: 3,
          onMailClick,
          onLogout: vi.fn(),
          onWhatsNew: vi.fn(),
        },
        React.createElement('div', null, 'Child'),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /Rook/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Mail (3 unread)' }));

    expect(onMailClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('shows help links and opens report bug from the header support menu', () => {
    const onReportBug = vi.fn();

    render(
      React.createElement(
        AppShell,
        {
          username: 'Rook',
          onReportBug,
          discordUrl: 'https://discord.gg/pocketrealm',
          knownIssuesUrl: 'https://status.pocketrealm.example/issues',
        },
        React.createElement('div', null, 'Child'),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Help and support' }));

    expect(screen.getByRole('menuitem', { name: /wiki/i }).getAttribute('href')).toBe('/wiki');
    expect(screen.getByRole('menuitem', { name: /discord/i }).getAttribute('href')).toBe('https://discord.gg/pocketrealm');
    expect(screen.getByRole('menuitem', { name: /known issues/i }).getAttribute('href')).toBe('https://status.pocketrealm.example/issues');

    fireEvent.click(screen.getByRole('menuitem', { name: /report bug/i }));

    expect(onReportBug).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('uses the same fixed header icon box for mail, help, and settings', () => {
    render(
      React.createElement(
        AppShell,
        {
          username: 'Rook',
          mailUnreadCount: 3,
          onMailClick: vi.fn(),
          onSettings: vi.fn(),
          onReportBug: vi.fn(),
          children: React.createElement('div', null, 'Child'),
        },
      ),
    );

    for (const label of ['Mail (3 unread)', 'Help and support', 'Open settings']) {
      const className = screen.getByRole('button', { name: label }).className;
      expect(className).toContain('flex');
      expect(className).toContain('h-6');
      expect(className).toContain('w-6');
      expect(className).toContain('items-center');
      expect(className).toContain('justify-center');
    }
  });

  it('keeps the header stable without the legacy realm switch control', () => {
    const appShellProps: React.ComponentProps<typeof AppShell> & {
      realmLabel: string;
      realmEndsAt: string | Date | null;
      activePlayerId: string | null;
      characters: CharacterSummary[];
      switchingPlayerId: string | null;
      onSwitchPlayer: (playerId: string) => void;
    } = {
      username: 'RookTheUnyieldingOfTheNorthAndSouth',
      turns: 42,
      mailUnreadCount: 3,
      onMailClick: vi.fn(),
      onSettings: vi.fn(),
      onLogout: vi.fn(),
      onWhatsNew: vi.fn(),
      realmLabel: 'Preseason',
      realmEndsAt: null,
      activePlayerId: 'permanent-player',
      characters: [
        {
          id: 'permanent-player',
          username: 'RookTheUnyieldingOfTheNorthAndSouth',
          characterLevel: 42,
          seasonId: null,
          seasonName: null,
          seasonStatus: null,
          seasonEndsAt: null,
        },
        {
          id: 'season-player',
          username: 'Rook_S1',
          characterLevel: 18,
          seasonId: 'season-1',
          seasonName: 'Season 1',
          seasonStatus: 'active',
          seasonEndsAt: '2099-01-01T00:00:00.000Z',
        },
      ],
      switchingPlayerId: 'season-player',
      onSwitchPlayer: vi.fn(),
    };

    render(
      React.createElement(
        AppShell,
        appShellProps,
        React.createElement('div', null, 'Child'),
      ),
    );

    expect(screen.queryByRole('button', { name: 'Switch character' })).toBeNull();
    expect(screen.queryByText('Preseason')).toBeNull();
  });
});
