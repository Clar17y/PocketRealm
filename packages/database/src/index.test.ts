import { PrismaClient } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('the database client of the game', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.resetModules();
    global.prisma = undefined;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  /** The class of the client. `instanceof` doesn't work with Prisma's. */
  async function clientFor(address: string) {
    vi.stubEnv('DATABASE_URL', address);
    return (await import('./index.js')).prisma.constructor;
  }

  it('is the direct one', async () => {
    expect((await clientFor('postgresql://postgres@localhost/game')).name).toBe('DirectClient');
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('is Prisma without an address', async () => {
    expect(await clientFor('')).toBe(PrismaClient);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each([
    ['for a parameter that only Prisma knows', 'postgresql://postgres@localhost/game?socket_timeout=5', "doesn't support socket_timeout"],
    ['if the address leaves open whether to encrypt', 'postgresql://postgres@db.example.test/game', 'needs sslmode=require or sslmode=disable'],
  ])('is Prisma, with a warning, %s', async (_name, address, reason) => {
    expect(await clientFor(address)).toBe(PrismaClient);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(reason));
  });
});
