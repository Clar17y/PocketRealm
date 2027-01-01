import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockPrisma } from '../../__test__/setup';
import { prisma } from '@pocketrealm/database';
import { takeUnwornItems } from './helpers';

describe('takeUnwornItems', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['all of them are there', 2, true],
    ['one has gone or was put on meanwhile', 1, false],
  ])('says whether %s', async (_name, count, expected) => {
    mockPrisma.item.deleteMany.mockResolvedValue({ count });

    expect(await takeUnwornItems(prisma, 'p1', ['sword', 'helmet'])).toBe(expected);
    expect(mockPrisma.item.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: { in: ['sword', 'helmet'] }, ownerId: 'p1', quantity: 1, equipment: { none: {} } },
    });
  });
});
