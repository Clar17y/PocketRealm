import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSession, endSession, isSessionMissing, moveOldLogin, readSession, storeSession } from './session';

const SESSION = { accessToken: 'header.access_-1.signature', refreshToken: 'header.refresh_-1.signature' };

beforeEach(() => {
  window.history.replaceState(null, '', '/game');
  localStorage.clear();
  clearSession();
});

describe('session', () => {
  it('is stored until the logout', () => {
    expect(readSession()).toBeNull();

    storeSession(SESSION);
    expect(readSession()).toEqual(SESSION);

    endSession();
    expect(readSession()).toBeNull();
  });

  it('tells a logout from a login that is just gone', () => {
    storeSession(SESSION);
    expect(isSessionMissing()).toBe(false);

    clearSession();
    expect(isSessionMissing()).toBe(true);

    endSession();
    expect(isSessionMissing()).toBe(false);
  });

  it('lasts 30 days, like its refresh token', () => {
    const write = vi.spyOn(document, 'cookie', 'set');

    storeSession(SESSION);

    expect(write.mock.calls[0][0]).toContain('; Max-Age=2592000;');
    write.mockRestore();
  });
});

describe('moveOldLogin', () => {
  beforeEach(() => {
    localStorage.setItem('accessToken', 'old-access');
    localStorage.setItem('refreshToken', 'old-refresh');
  });

  it('takes over a login from localStorage', () => {
    moveOldLogin();

    expect(readSession()).toEqual({ accessToken: 'old-access', refreshToken: 'old-refresh' });
    expect(localStorage.length).toBe(0);
  });

  it('prefers the shared login and forgets the old one', () => {
    storeSession(SESSION);

    moveOldLogin();

    expect(readSession()).toEqual(SESSION);
    expect(localStorage.length).toBe(0);
  });

  it('does not undo a logout on another website', () => {
    endSession();

    moveOldLogin();

    expect(readSession()).toBeNull();
    expect(localStorage.length).toBe(0);
  });
});
