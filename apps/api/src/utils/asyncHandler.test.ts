import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { asyncHandler } from './asyncHandler';

const res = {} as Response;

function request(method: string, accountId?: string): Request {
  return { method, player: accountId ? { accountId } : undefined } as Request;
}

/** Sends all requests in the same moment and tells how many of them ran side by side. */
async function sideBySide(requests: Request[]): Promise<number> {
  let running = 0;
  let most = 0;
  const handler = asyncHandler(async () => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setImmediate(resolve));
    running -= 1;
  });
  await Promise.all(requests.map((req) => handler(req, res, vi.fn())));
  return most;
}

describe('asyncHandler', () => {
  it('passes an error of the handler on', async () => {
    const error = new Error('broken');
    const next: NextFunction = vi.fn();
    await asyncHandler(async () => {
      throw error;
    })(request('GET'), res, next);

    expect(next).toHaveBeenCalledWith(error);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('runs two %s requests of one account one after another', async (method) => {
    expect(await sideBySide([request(method, 'ann'), request('POST', 'ann')])).toBe(1);
  });

  it('reads side by side', async () => {
    expect(await sideBySide([request('GET', 'ann'), request('GET', 'ann'), request('POST', 'ann')])).toBe(3);
  });

  it('lets different accounts and visitors act side by side', async () => {
    expect(await sideBySide([request('POST', 'ann'), request('POST', 'ben'), request('POST'), request('POST')])).toBe(4);
  });

  it('starts the handler behind a check that uses the same wrapper', async () => {
    const req = request('POST', 'ann');
    const handled = new Promise<void>((resolve) => {
      const handler = asyncHandler(async () => resolve());
      void asyncHandler(async (_req, _res, next) => next())(req, res, () => void handler(req, res, vi.fn()));
    });

    await expect(handled).resolves.toBeUndefined();
  });
});
