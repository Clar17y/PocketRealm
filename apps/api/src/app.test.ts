import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { RATE_LIMIT_CONSTANTS } from '@pocketrealm/shared';
import { createApp } from './app';

vi.hoisted(() => {
  process.env.RESEND_API_KEY = 're_test';
});

function buildApp() {
  return createApp({
    isAllowedCorsOrigin: () => true,
  });
}

describe('createApp request IDs', () => {
  it('preserves a valid client-provided UUID request ID', async () => {
    const requestId = '123e4567-e89b-12d3-a456-426614174000';

    const res = await request(buildApp())
      .get('/health/live')
      .set('x-request-id', requestId);

    expect(res.headers['x-request-id']).toBe(requestId);
  });
});

describe('createApp rate limits behind the two proxies of Render', () => {
  it('counts visitors, not proxies or made-up addresses', async () => {
    const app = buildApp();
    const remaining = async (forwardedFor: string) => {
      const res = await request(app).get('/api/v1/turns').set('x-forwarded-for', forwardedFor);
      return Number(res.headers['ratelimit-remaining']);
    };

    const first = RATE_LIMIT_CONSTANTS.GLOBAL_MAX - 1;

    expect(await remaining('203.0.113.7, 198.51.100.1')).toBe(first);
    expect(await remaining('203.0.113.7, 198.51.100.2')).toBe(first - 1);
    expect(await remaining('192.0.2.1, 203.0.113.7, 198.51.100.1')).toBe(first - 2);
    expect(await remaining('203.0.113.8, 198.51.100.1')).toBe(first);
  });
});
