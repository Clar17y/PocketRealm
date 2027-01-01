import { resolveUrl } from '../resolveUrl';
import { clearSession, isSessionMissing, readSession, storeSession } from '../session';

const API_URL = resolveUrl();

export interface ApiResponse<T> {
  data?: T;
  error?: { message: string; code: string };
}

export type ApiRequestOptions = RequestInit & {
  auth?: 'include' | 'omit';
};

export async function checkApiReady(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/health/ready`, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface TurnStateResponse {
  currentTurns: number;
  timeToCapMs: number | null;
  lastRegenAt: string;
}

export interface TaxInfo {
  rate: number;
  amount: number;
  guildId: string;
}

const ACCESS_TOKEN_REFRESH_WINDOW_MS = 60_000;
/** How long a refused refresh waits for the tokens of another tab or website. */
const OTHER_REFRESH_WAIT_MS = 3_000;
const OTHER_REFRESH_POLL_MS = 100;
let refreshInFlight: Promise<boolean> | null = null;

export function readJwtPayload(token: string): { exp?: number; playerId?: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded)) as { exp?: number; playerId?: string };
  } catch {
    return null;
  }
}

function getJwtExpMs(token: string): number | null {
  const exp = readJwtPayload(token)?.exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}

/** Gets new tokens for the login, and removes the login if the server refuses it for good. */
export function refreshTokens(): Promise<boolean> {
  refreshInFlight ??= requestNewTokens().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function requestNewTokens(): Promise<boolean> {
  const session = readSession();
  if (!session) return false;

  const isStillStored = () => readSession()?.refreshToken === session.refreshToken;

  try {
    const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: session.refreshToken }),
    });

    const json = (await res.json().catch(() => null)) as
      | { accessToken?: string; refreshToken?: string; error?: { message: string; code: string } }
      | null;

    if (res.ok) {
      if (!json?.accessToken || !json.refreshToken) return false;
      // Don't undo a logout or a change of character that happened during the request. But if the login is just gone,
      // another tab or website has given it up, because it waited in vain for these tokens.
      if (isStillStored() || isSessionMissing()) {
        storeSession({ accessToken: json.accessToken, refreshToken: json.refreshToken });
      }
      return readSession() !== null;
    }

    const code = json?.error?.code;
    if (code !== 'INVALID_TOKEN' && code !== 'MISSING_TOKEN') return false;
  } catch {
    return false;
  }

  // A refresh token works once. If another tab or website used it at the same moment, its new tokens are on the way.
  const deadline = Date.now() + OTHER_REFRESH_WAIT_MS;
  while (isStillStored()) {
    if (Date.now() >= deadline) {
      clearSession();
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, OTHER_REFRESH_POLL_MS));
  }
  return readSession() !== null;
}

export async function ensureFreshAccessToken(): Promise<boolean> {
  const token = readSession()?.accessToken;
  if (!token) return false;

  const expMs = getJwtExpMs(token);
  const shouldRefresh = typeof expMs === 'number' && expMs - Date.now() < ACCESS_TOKEN_REFRESH_WINDOW_MS;
  return shouldRefresh ? refreshTokens() : true;
}

export async function fetchApi<T>(
  endpoint: string,
  options: ApiRequestOptions = {},
  attempt = 0
): Promise<ApiResponse<T>> {
  const { auth = 'include', ...requestOptions } = options;
  const includeAuth = auth === 'include';
  // Only skip token refresh for unauthenticated auth endpoints (login, register, refresh, etc.)
  // Authenticated auth endpoints (resend-verification, change-email, change-password) need refresh.
  const AUTH_NO_REFRESH = ['/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/refresh', '/api/v1/auth/logout', '/api/v1/auth/forgot-password', '/api/v1/auth/reset-password', '/api/v1/auth/verify-email'];
  const isAuthEndpoint = AUTH_NO_REFRESH.some(p => endpoint === p);

  const token = includeAuth ? readSession()?.accessToken : undefined;

  if (!isAuthEndpoint && token) {
    const expMs = getJwtExpMs(token);
    const shouldRefreshSoon = typeof expMs === 'number' && expMs - Date.now() < ACCESS_TOKEN_REFRESH_WINDOW_MS;
    if (shouldRefreshSoon) {
      await refreshTokens();
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((requestOptions.headers as Record<string, string>) || {}),
  };

  const latestToken = includeAuth ? readSession()?.accessToken : undefined;
  if (latestToken) {
    headers['Authorization'] = `Bearer ${latestToken}`;
  }

  try {
    const res = await fetch(`${API_URL}${endpoint}`, {
      ...requestOptions,
      headers,
      credentials: includeAuth ? requestOptions.credentials ?? 'include' : 'omit',
    });

    let jsonParsed = false;
    const json = await res.json().then((v: unknown) => { jsonParsed = true; return v; }).catch(() => null) as
      | (T & { error?: { message: string; code: string } })
      | { error?: { message: string; code: string } }
      | null;

    if (res.status === 429) {
      window.dispatchEvent(new CustomEvent('api:rate-limited'));
      return { error: { message: 'Too many requests', code: 'RATE_LIMITED' } };
    }

    if (!res.ok) {
      if (includeAuth && !isAuthEndpoint && res.status === 401 && attempt === 0) {
        if (await refreshTokens()) {
          return fetchApi<T>(endpoint, options, attempt + 1);
        }
      }

      if (json && 'error' in json && json.error) return { error: json.error };
      // Only for an address that a server doesn't know yet, it answers 404 without an error of ours.
      return {
        error: res.status === 404
          ? { message: 'This backend does not have this yet', code: 'UNKNOWN_ROUTE' }
          : { message: 'Unknown error', code: 'UNKNOWN' },
      };
    }

    if (!jsonParsed) return { error: { message: 'Invalid server response', code: 'INVALID_RESPONSE' } };
    return { data: json as T };
  } catch (err) {
    return { error: { message: 'Network error', code: 'NETWORK_ERROR' } };
  }
}
