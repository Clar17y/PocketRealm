'use client';

import { useState, useEffect, useCallback } from 'react';
import { getPlayer, readJwtPayload, refreshTokens } from '@/lib/api';
import { endSession, moveOldLogin, readSession, storeSession } from '@/lib/session';

interface Player {
  id: string;
  username: string;
  email: string;
  role: string;
  emailVerified: boolean;
  isPremium: boolean;
  premiumExpiresAt: string | null;
  seasonId: string | null;
}

interface AuthState {
  player: Player | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}

const SIGNED_OUT: AuthState = { player: null, isLoading: false, isAuthenticated: false };
const LOADING: AuthState = { ...SIGNED_OUT, isLoading: true };

export function useAuth() {
  const [state, setState] = useState<AuthState>(LOADING);
  const shownPlayerId = state.player?.id;

  const setAuthenticatedState = useCallback((player: Player) => {
    setState({
      player,
      isLoading: false,
      isAuthenticated: true,
    });
  }, []);

  /** The API calls remove a login that the server refuses for good. After any other failure it may still work later. */
  const failRefresh = useCallback((): never => {
    const isSignedOut = !readSession();
    setState((current) => (isSignedOut ? SIGNED_OUT : { ...current, isLoading: false }));
    throw new Error('Failed to refresh account.');
  }, []);

  const refreshPlayer = useCallback(async () => {
    const { data } = await getPlayer();
    if (!data) return failRefresh();

    setAuthenticatedState(data.player);
    return data.player;
  }, [failRefresh, setAuthenticatedState]);

  const checkAuth = useCallback(async () => {
    moveOldLogin();
    if (!readSession()) failRefresh();

    const { data } = await getPlayer();
    if (data) {
      setAuthenticatedState(data.player);
      return;
    }

    if (!(await refreshTokens())) failRefresh();
    await refreshPlayer();
  }, [failRefresh, refreshPlayer, setAuthenticatedState]);

  useEffect(() => {
    void checkAuth().catch(() => undefined);
  }, [checkAuth]);

  // The player may have logged in or out or switched the character in another tab or on another website.
  useEffect(() => {
    if (state.isLoading) return;

    const followLogin = () => {
      if (document.visibilityState !== 'visible') return;

      const session = readSession();
      if (!session) {
        if (shownPlayerId) setState(SIGNED_OUT);
      } else if (!shownPlayerId) {
        void checkAuth().catch(() => undefined);
      } else {
        const playerId = readJwtPayload(session.accessToken)?.playerId;
        if (!playerId || playerId === shownPlayerId) return;

        setState(LOADING); // A click on what this page still shows would count for the other character.
        window.location.reload();
      }
    };

    // It may have happened while this page was loading.
    if (shownPlayerId) followLogin();

    window.addEventListener('focus', followLogin);
    window.addEventListener('pageshow', followLogin); // The back button can show a page again as it was.
    document.addEventListener('visibilitychange', followLogin);
    return () => {
      window.removeEventListener('focus', followLogin);
      window.removeEventListener('pageshow', followLogin);
      document.removeEventListener('visibilitychange', followLogin);
    };
  }, [checkAuth, shownPlayerId, state.isLoading]);

  const setTokens = useCallback((accessToken: string, refreshToken: string, player: Player) => {
    storeSession({ accessToken, refreshToken });
    setAuthenticatedState(player);
  }, [setAuthenticatedState]);

  const storeTokens = useCallback((accessToken: string, refreshToken: string) => {
    storeSession({ accessToken, refreshToken });
  }, []);

  const logout = useCallback(() => {
    endSession();
    setState(SIGNED_OUT);
  }, []);

  return {
    ...state,
    setTokens,
    storeTokens,
    logout,
    checkAuth,
    refreshPlayer,
  };
}
