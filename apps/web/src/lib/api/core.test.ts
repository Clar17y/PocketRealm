import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSession, endSession, readSession, storeSession } from '../session';
import { checkApiReady, ensureFreshAccessToken, fetchApi, refreshTokens } from './core';

function base64Url(value: object): string {
  return btoa(JSON.stringify(value))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function accessTokenExpiringAt(expSeconds: number): string {
  return `${base64Url({ alg: 'none' })}.${base64Url({ exp: expSeconds })}.signature`;
}

function jsonResponse(body: object, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function authorizationOf(call: unknown[] | undefined): string | undefined {
  return ((call?.[1] as RequestInit | undefined)?.headers as Record<string, string> | undefined)?.Authorization;
}

const OLD_SESSION = { accessToken: 'old-access-token', refreshToken: 'old-refresh-token' };
const NEW_SESSION = { accessToken: 'new-access-token', refreshToken: 'new-refresh-token' };
const OTHER_SESSION = { accessToken: 'other-access-token', refreshToken: 'other-refresh-token' };
const REFUSED = { error: { message: 'Invalid or expired token', code: 'INVALID_TOKEN' } };

beforeEach(() => {
  window.history.replaceState(null, '', '/game');
  clearSession();
});

describe('fetchApi auth options', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('omits auth headers and token refresh for public requests', async () => {
    storeSession({
      accessToken: accessTokenExpiringAt(Math.floor(Date.now() / 1000) + 30),
      refreshToken: 'refresh-token',
    });

    const result = await fetchApi<{ ok: boolean }>('/api/v1/leaderboard/public-summary', { auth: 'omit' });

    expect(result.data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.credentials).toBe('omit');
    expect(authorizationOf(fetchMock.mock.calls[0])).toBeUndefined();
  });

  it('repeats a refused request with refreshed tokens', async () => {
    storeSession(OLD_SESSION);
    fetchMock
      .mockResolvedValueOnce(jsonResponse(REFUSED, 401))
      .mockResolvedValueOnce(jsonResponse(NEW_SESSION))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const result = await fetchApi<{ ok: boolean }>('/api/v1/player');

    expect(result.data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(authorizationOf(fetchMock.mock.calls[0])).toBe('Bearer old-access-token');
    expect(authorizationOf(fetchMock.mock.calls[2])).toBe('Bearer new-access-token');
  });

  it('tells an address that the backend does not know from something that it did not find', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('<pre>Cannot GET /api/v1/raids</pre>', { status: 404 }))
      .mockResolvedValueOnce(jsonResponse({ error: { message: 'Raid not found', code: 'NOT_FOUND' } }, 404))
      .mockResolvedValueOnce(new Response('<h1>Bad Gateway</h1>', { status: 502 }));

    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await fetchApi('/api/v1/raids')).error?.code);

    expect(codes).toEqual(['UNKNOWN_ROUTE', 'NOT_FOUND', 'UNKNOWN']);
  });
});

describe('checkApiReady', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns true when the readiness endpoint succeeds without auth', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));

    await expect(checkApiReady()).resolves.toBe(true);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/health\/ready$/);
    expect(init.credentials).toBe('omit');
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('returns false when the readiness endpoint fails', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ status: 'error' }), { status: 503 }));

    await expect(checkApiReady()).resolves.toBe(false);
  });

  it('returns false when the readiness request throws', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));

    await expect(checkApiReady()).resolves.toBe(false);
  });
});

describe('ensureFreshAccessToken', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-08T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('returns false when no access token is stored', async () => {
    await expect(ensureFreshAccessToken()).resolves.toBe(false);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps a valid access token without refreshing', async () => {
    storeSession({
      accessToken: accessTokenExpiringAt(Math.floor(Date.now() / 1000) + 120),
      refreshToken: 'refresh-token',
    });

    await expect(ensureFreshAccessToken()).resolves.toBe(true);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refreshes an expired access token before socket reconnect', async () => {
    storeSession({
      accessToken: accessTokenExpiringAt(Math.floor(Date.now() / 1000) - 60),
      refreshToken: 'refresh-token',
    });
    fetchMock.mockResolvedValue(jsonResponse(NEW_SESSION));

    await expect(ensureFreshAccessToken()).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(readSession()).toEqual(NEW_SESSION);
  });

  it('returns false when an expired access token cannot be refreshed', async () => {
    storeSession({
      accessToken: accessTokenExpiringAt(Math.floor(Date.now() / 1000) - 60),
      refreshToken: 'refresh-token',
    });
    fetchMock.mockRejectedValue(new Error('network down'));

    await expect(ensureFreshAccessToken()).resolves.toBe(false);
  });
});

describe('refreshTokens', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    storeSession(OLD_SESSION);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sends one request for calls of the same moment', async () => {
    fetchMock.mockResolvedValue(jsonResponse(NEW_SESSION));

    await expect(Promise.all([refreshTokens(), refreshTokens()])).resolves.toEqual([true, true]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).body).toBe('{"refreshToken":"old-refresh-token"}');
    expect(readSession()).toEqual(NEW_SESSION);
  });

  it('uses the tokens that another tab or website gets with the same refresh token', async () => {
    fetchMock.mockResolvedValue(jsonResponse(REFUSED, 401));

    const refreshed = refreshTokens();
    await vi.advanceTimersByTimeAsync(2_000);
    storeSession(OTHER_SESSION);
    await vi.advanceTimersByTimeAsync(100);

    await expect(refreshed).resolves.toBe(true);
    expect(readSession()).toEqual(OTHER_SESSION);
  });

  it('removes a login that the server refuses for good', async () => {
    fetchMock.mockResolvedValue(jsonResponse(REFUSED, 401));

    const refreshed = refreshTokens();
    await vi.advanceTimersByTimeAsync(2_900);
    expect(readSession()).toEqual(OLD_SESSION);
    await vi.advanceTimersByTimeAsync(200);

    await expect(refreshed).resolves.toBe(false);
    expect(readSession()).toBeNull();
  });

  it.each([
    { name: 'the network is down', answer: () => Promise.reject(new Error('network down')) },
    { name: 'the server has an error', answer: () => Promise.resolve(jsonResponse({ error: { code: 'INTERNAL_ERROR' } }, 500)) },
    { name: 'the answer has no tokens', answer: () => Promise.resolve(jsonResponse({})) },
  ])('keeps the login when $name', async ({ answer }) => {
    fetchMock.mockImplementation(answer);

    await expect(refreshTokens()).resolves.toBe(false);

    expect(readSession()).toEqual(OLD_SESSION);
  });

  it('does not undo a logout that happens during the request', async () => {
    fetchMock.mockImplementation(async () => {
      endSession();
      return jsonResponse(NEW_SESSION);
    });

    await expect(refreshTokens()).resolves.toBe(false);

    expect(readSession()).toBeNull();
  });

  it('brings the login back when another tab or website has waited for it in vain', async () => {
    fetchMock.mockImplementation(async () => {
      clearSession();
      return jsonResponse(NEW_SESSION);
    });

    await expect(refreshTokens()).resolves.toBe(true);

    expect(readSession()).toEqual(NEW_SESSION);
  });

  it('does not undo a change of character that happens during the request', async () => {
    fetchMock.mockImplementation(async () => {
      storeSession(OTHER_SESSION);
      return jsonResponse(NEW_SESSION);
    });

    await expect(refreshTokens()).resolves.toBe(true);

    expect(readSession()).toEqual(OTHER_SESSION);
  });
});
