import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveUrl } from './resolveUrl';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('resolveUrl', () => {
  it.each([
    { page: 'https://rattle.pocketrealm.gg/game', configured: 'https://api.example.com', api: 'https://api-rattle.pocketrealm.gg' },
    { page: 'https://blood.pocketrealm.gg/login', configured: 'https://api.example.com', api: 'https://api-blood.pocketrealm.gg' },
    { page: 'https://www.pocketrealm.gg/game', configured: 'https://api.example.com', api: 'https://api.example.com' },
    { page: 'http://192.168.0.5:3002/game', configured: 'http://localhost:4000', api: 'http://192.168.0.5:4000' },
  ])('$page talks to $api', ({ page, configured, api }) => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', configured);
    vi.stubGlobal('window', { location: new URL(page) });

    expect(resolveUrl()).toBe(api);
  });
});
