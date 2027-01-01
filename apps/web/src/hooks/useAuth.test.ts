import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMock = vi.hoisted(() => ({
  getPlayer: vi.fn(),
  readJwtPayload: vi.fn(),
  refreshTokens: vi.fn(),
}));

vi.mock('@/lib/api', () => apiMock);

import { clearSession, endSession, isSessionMissing, readSession, storeSession } from '@/lib/session';
import { useAuth } from './useAuth';

const SESSION = { accessToken: 'access-token', refreshToken: 'refresh-token' };
const PLAYER = {
  id: 'player-1',
  username: 'Rook',
  email: 'rook@example.com',
  role: 'player',
  emailVerified: false,
  isPremium: false,
  premiumExpiresAt: null,
  seasonId: null,
};
const NETWORK_ERROR = { data: null, error: { message: 'Network error', code: 'NETWORK_ERROR' } };

async function renderAuth() {
  const { result } = renderHook(() => useAuth());
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  return result;
}

describe('useAuth', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/game');
    localStorage.clear();
    clearSession();
    vi.resetAllMocks();
    apiMock.getPlayer.mockResolvedValue({ data: { player: PLAYER }, error: null });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('loads the player of the stored login', async () => {
    storeSession(SESSION);

    const auth = await renderAuth();

    expect(auth.current.isAuthenticated).toBe(true);
    expect(auth.current.player).toEqual(PLAYER);
    expect(apiMock.refreshTokens).not.toHaveBeenCalled();
  });

  it('takes over a login that was stored before the websites shared it', async () => {
    localStorage.setItem('accessToken', SESSION.accessToken);
    localStorage.setItem('refreshToken', SESSION.refreshToken);

    const auth = await renderAuth();

    expect(auth.current.isAuthenticated).toBe(true);
    expect(readSession()).toEqual(SESSION);
  });

  it('is signed out without a login', async () => {
    const auth = await renderAuth();

    expect(auth.current.isAuthenticated).toBe(false);
    expect(apiMock.getPlayer).not.toHaveBeenCalled();
    await expect(auth.current.checkAuth()).rejects.toThrow('Failed to refresh account.');
  });

  it('loads the player again after a refresh', async () => {
    storeSession(SESSION);
    apiMock.getPlayer.mockResolvedValueOnce(NETWORK_ERROR);
    apiMock.refreshTokens.mockResolvedValue(true);

    const auth = await renderAuth();

    expect(apiMock.refreshTokens).toHaveBeenCalledTimes(1);
    expect(auth.current.player).toEqual(PLAYER);
  });

  it('is signed out when the server has refused the login', async () => {
    storeSession(SESSION);
    apiMock.getPlayer.mockResolvedValue({ data: null, error: { message: 'expired', code: 'INVALID_TOKEN' } });
    apiMock.refreshTokens.mockImplementation(async () => {
      clearSession();
      return false;
    });

    const auth = await renderAuth();

    expect(auth.current.isAuthenticated).toBe(false);
    expect(apiMock.getPlayer).toHaveBeenCalledTimes(1);
    await expect(auth.current.checkAuth()).rejects.toThrow('Failed to refresh account.');
  });

  it('keeps the login when the player cannot be loaded for another reason', async () => {
    storeSession(SESSION);
    apiMock.getPlayer.mockResolvedValue(NETWORK_ERROR);
    apiMock.refreshTokens.mockResolvedValue(false);

    const auth = await renderAuth();

    expect(auth.current.isAuthenticated).toBe(false);
    expect(apiMock.getPlayer).toHaveBeenCalledTimes(1);
    expect(readSession()).toEqual(SESSION);
  });

  it('refreshes player data without logging out on transient player fetch failures', async () => {
    const auth = await renderAuth();
    act(() => auth.current.setTokens(SESSION.accessToken, SESSION.refreshToken, PLAYER));
    apiMock.getPlayer.mockResolvedValue(NETWORK_ERROR);

    await act(async () => {
      await expect(auth.current.refreshPlayer()).rejects.toThrow('Failed to refresh account.');
    });

    expect(auth.current.isAuthenticated).toBe(true);
    expect(auth.current.player).toEqual(PLAYER);
  });

  it('removes the login at logout', async () => {
    storeSession(SESSION);
    const auth = await renderAuth();

    act(() => auth.current.logout());

    expect(auth.current.isAuthenticated).toBe(false);
    expect(readSession()).toBeNull();
    expect(isSessionMissing()).toBe(false);
  });

  describe('when the player comes back from another tab or website', () => {
    const reload = vi.fn();

    beforeEach(() => {
      vi.stubGlobal('location', { hostname: 'localhost', protocol: 'http:', reload });
    });

    it.each(['focus', 'pageshow'])('signs out after a logout there, at %s', async (event) => {
      storeSession(SESSION);
      const auth = await renderAuth();

      endSession();
      act(() => void window.dispatchEvent(new Event(event)));

      expect(auth.current.isAuthenticated).toBe(false);
      expect(auth.current.player).toBeNull();
    });

    it('signs out after a logout there that happened while it was loading', async () => {
      storeSession(SESSION);
      apiMock.getPlayer.mockImplementation(async () => {
        endSession();
        return { data: { player: PLAYER }, error: null };
      });

      const auth = await renderAuth();

      expect(auth.current.isAuthenticated).toBe(false);
      expect(auth.current.player).toBeNull();
    });

    it('signs in after a login there', async () => {
      const auth = await renderAuth();
      expect(auth.current.isAuthenticated).toBe(false);

      storeSession(SESSION);
      act(() => void document.dispatchEvent(new Event('visibilitychange')));

      await waitFor(() => expect(auth.current.player).toEqual(PLAYER));
    });

    it.each([
      { playerId: 'player-1', reloads: 0 },
      { playerId: 'player-2', reloads: 1 },
      { playerId: undefined, reloads: 0 },
    ])('reloads $reloads times when the login there is for $playerId', async ({ playerId, reloads }) => {
      storeSession(SESSION);
      const auth = await renderAuth();
      apiMock.readJwtPayload.mockReturnValue({ playerId });

      act(() => void window.dispatchEvent(new Event('focus')));

      expect(reload).toHaveBeenCalledTimes(reloads);
      expect(auth.current.isLoading).toBe(reloads > 0);
      expect(apiMock.getPlayer).toHaveBeenCalledTimes(1);
    });
  });
});
