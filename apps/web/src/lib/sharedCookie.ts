import { findBackend } from './backends';

/**
 * The pages that can use these cookies. With one path for the whole site, the browser would send the cookies along with
 * every request, also with those that next.config.mjs passes on to the analytics service.
 *
 * A page has the cookies of the address that it was loaded with, whatever the router shows later. So every link to these
 * pages from another one has to load them: <a>, not <Link>.
 */
const PAGES = ['/game', '/login', '/register', '/verify-email'];

/** The longest that browsers accept. Safari and Brave keep a cookie from a script for only seven days. */
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

/** Writes a cookie that the websites of all backends share. Only the browser writes and reads them. */
export function writeCookie(name: string, value: string, maxAgeSeconds = MAX_AGE_SECONDS): void {
  const domain = findBackend(window.location.hostname) ? '; Domain=pocketrealm.gg' : '';
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  for (const page of PAGES) {
    document.cookie = `${name}=${value}; Path=${page}; Max-Age=${maxAgeSeconds}; SameSite=Lax${domain}${secure}`;
  }
}

export function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  const cookie = document.cookie.split('; ').find((entry) => entry.startsWith(prefix));
  return cookie ? cookie.slice(prefix.length) : null;
}

export function deleteCookie(name: string): void {
  writeCookie(name, '', 0);
}
