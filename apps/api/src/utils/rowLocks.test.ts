import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockPrisma } from '../__test__/setup';
import { prisma } from '@pocketrealm/database';
import { runAction } from './actionEffects';
import { lockPlayers } from './rowLocks';

describe('lockPlayers', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('holds these players', async () => {
    await lockPlayers(prisma, 'p2', 'p1');

    expect(mockPrisma.$queryRaw).toHaveBeenCalledExactlyOnceWith(expect.anything(), ['p2', 'p1']);
  });

  it('holds nobody for an action in memory, because its changes are compared when they are saved', async () => {
    await runAction('p1', () => lockPlayers(prisma, 'p1'));

    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
  });
});
