import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteCookie, readCookie, writeCookie } from './sharedCookie';

function openPage(url: string): string[] {
  const written: string[] = [];
  vi.stubGlobal('window', { location: new URL(url) });
  vi.stubGlobal('document', {
    set cookie(value: string) {
      written.push(value);
    },
  });
  return written;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('writeCookie', () => {
  it.each(['www', 'rattle', 'blood'])('shares a cookie of %s with the other websites', (name) => {
    const written = openPage(`https://${name}.pocketrealm.gg/game`);

    writeCookie('name', 'value');

    expect(written).toEqual([
      'name=value; Path=/game; Max-Age=34560000; SameSite=Lax; Domain=pocketrealm.gg; Secure',
      'name=value; Path=/login; Max-Age=34560000; SameSite=Lax; Domain=pocketrealm.gg; Secure',
      'name=value; Path=/register; Max-Age=34560000; SameSite=Lax; Domain=pocketrealm.gg; Secure',
      'name=value; Path=/verify-email; Max-Age=34560000; SameSite=Lax; Domain=pocketrealm.gg; Secure',
    ]);
  });

  it.each([
    { url: 'http://192.168.0.5:3002/game', expected: 'name=value; Path=/game; Max-Age=34560000; SameSite=Lax' },
    { url: 'https://preview.example.com/game', expected: 'name=value; Path=/game; Max-Age=34560000; SameSite=Lax; Secure' },
  ])('keeps a cookie of $url on that host', ({ url, expected }) => {
    const written = openPage(url);

    writeCookie('name', 'value');

    expect(written[0]).toBe(expected);
  });
});

describe('readCookie', () => {
  it.each(['/game', '/game?screen=arena', '/login', '/register', '/verify-email?token=1'])(
    'finds a cookie among others on %s until it is deleted',
    (path) => {
      window.history.replaceState(null, '', path);
      writeCookie('other_name', 'other');
      writeCookie('name', 'a=b');
      writeCookie('name_other', 'other');
      expect(readCookie('name')).toBe('a=b');

      deleteCookie('name');
      expect(readCookie('name')).toBeNull();
      expect(readCookie('other_name')).toBe('other');
    },
  );

  // next.config.mjs passes the last two on to the analytics service.
  it.each(['/', '/wiki', '/assets/zones/zone_millbrook.webp', '/js/script.js', '/proxy/api/event'])(
    'is not for %s',
    (path) => {
      window.history.replaceState(null, '', path);
      writeCookie('name', 'value');

      expect(document.cookie).toBe('');
    },
  );
});
