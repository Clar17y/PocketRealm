import { deleteCookie, readCookie, writeCookie } from './sharedCookie';

/** One login for the websites of all backends, which accept each other's tokens. */
export interface Session {
  accessToken: string;
  refreshToken: string;
}

const SESSION_COOKIE = 'pocketrealm_session';
/** As long as a refresh token. After that, neither a login nor the mark of a logout has any use. */
const SESSION_SECONDS = 30 * 24 * 60 * 60;
/** The mark of a logout. Without it, an older login could come back. */
const LOGGED_OUT = 'logged-out';

export function readSession(): Session | null {
  if (typeof window === 'undefined') return null;

  const [accessToken, refreshToken] = readCookie(SESSION_COOKIE)?.split(':') ?? [];
  return refreshToken ? { accessToken, refreshToken } : null;
}

export function storeSession({ accessToken, refreshToken }: Session): void {
  writeCookie(SESSION_COOKIE, `${accessToken}:${refreshToken}`, SESSION_SECONDS);
}

/** Logs the player out on all websites. */
export function endSession(): void {
  writeCookie(SESSION_COOKIE, LOGGED_OUT, SESSION_SECONDS);
}

/** Forgets a login that the server refuses. */
export function clearSession(): void {
  deleteCookie(SESSION_COOKIE);
}

/** There is no login, and the player hasn't logged out either. */
export function isSessionMissing(): boolean {
  return readCookie(SESSION_COOKIE) === null;
}

/**
 * Takes over a login from before the cookie, when each website kept its own in localStorage.
 * Can go in February 2027, because their refresh tokens last 30 days.
 */
export function moveOldLogin(): void {
  const accessToken = localStorage.getItem('accessToken') ?? '';
  const refreshToken = localStorage.getItem('refreshToken');
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');

  if (refreshToken && isSessionMissing()) {
    storeSession({ accessToken, refreshToken });
  }
}
