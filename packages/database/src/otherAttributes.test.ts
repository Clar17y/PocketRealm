import { PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';
import { isLocal, rolledBack } from './direct/__test__/database';

/** Needs a migrated database on this machine in DATABASE_URL and leaves nothing behind. */
describe.skipIf(!isLocal)('a server that knows only some attributes', () => {
  const prisma = new PrismaClient();
  afterAll(() => prisma.$disconnect());

  it('keeps the points in the others when it saves a player', async () => {
    const saved = await rolledBack(prisma, async (db) => {
      await db.account.create({ data: { id: 'account', email: 'attributes@example.test', passwordHash: 'hash' } });
      await db.player.create({ data: { id: 'ann', username: 'Ann', accountId: 'account', attributes: { luck: 1, spirit: 4 } } });
      return db.player.update({
        where: { id: 'ann' },
        data: { attributes: { luck: 2, evasion: 0 } },
        select: { attributes: true },
      });
    });

    expect(saved.attributes).toEqual({ luck: 2, evasion: 0, spirit: 4 });
  });
});
