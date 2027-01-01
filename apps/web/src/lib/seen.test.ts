import { beforeEach, describe, expect, it } from 'vitest';
import { getSeen, setSeen, shareSeen } from './seen';
import { deleteCookie, readCookie, writeCookie } from './sharedCookie';

const COOKIE = 'pocketrealm_seen';

beforeEach(() => {
  window.history.replaceState(null, '', '/game');
  localStorage.clear();
  deleteCookie(COOKIE);
});

describe('seen', () => {
  it('remembers for this website and for the others', () => {
    setSeen('howto_casino');
    setSeen('lastSeenChangelog', '0.80');

    expect(getSeen('howto_casino')).toBe('1');
    expect(getSeen('howto_zones')).toBeNull();
    expect(localStorage.getItem('howto_casino')).toBe('1');
    expect(readCookie(COOKIE)).toBe('howto_casino=1&lastSeenChangelog=0.80');
  });

  it('knows what another website has shown', () => {
    writeCookie(COOKIE, 'howto_casino=1');

    expect(getSeen('howto_casino')).toBe('1');
  });

  it('still knows it when the browser has dropped the cookie', () => {
    setSeen('howto_casino');
    deleteCookie(COOKIE);

    expect(getSeen('howto_casino')).toBe('1');
  });
});

describe('shareSeen', () => {
  it('passes on what only this website remembers', () => {
    localStorage.setItem('howto_casino', '1');
    localStorage.setItem('unrelated', '1');
    writeCookie(COOKIE, 'howto_zones=1');

    shareSeen();

    expect(readCookie(COOKIE)).toBe('howto_zones=1&howto_casino=1');
  });

  it('takes over what another website has shown', () => {
    writeCookie(COOKIE, 'howto_casino=1');

    shareSeen();

    expect(localStorage.getItem('howto_casino')).toBe('1');
  });

  it.each([
    { here: '0.99', there: '0.100' },
    { here: '0.100', there: '0.99' },
  ])('keeps the newer news of $here here and $there on another website', ({ here, there }) => {
    localStorage.setItem('lastSeenChangelog', here);
    writeCookie(COOKIE, `lastSeenChangelog=${there}`);

    shareSeen();

    expect(localStorage.getItem('lastSeenChangelog')).toBe('0.100');
    expect(readCookie(COOKIE)).toBe('lastSeenChangelog=0.100');
  });
});
