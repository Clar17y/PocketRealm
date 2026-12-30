import { PrismaClient } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDirectClient, type DatabaseClient } from './client';
import { UnsupportedQuery } from './errors';

/**
 * These tests show what several calls have to do with each other: what is undone, who waits and what fails. Both clients
 * have to behave the same. They need a migrated database on this machine in DATABASE_URL and use a table that no other
 * table refers to.
 */
const given = process.env.DATABASE_URL ?? 'postgresql://nowhere';
const isLocal = ['localhost', '127.0.0.1'].includes(new URL(given).hostname);
/** The clients are created even if the tests are skipped. They don't connect then, but would warn about some addresses. */
const url = isLocal ? given : 'postgresql://localhost';
const discordGuildId = 'direct-client-test';
const profile = (discordUserId: string) => ({ discordGuildId, discordUserId });

/** With a single connection for writes and transactions, one transaction is enough to keep everybody else waiting. */
function withOneConnection(connectionString: string): string {
  const { href } = new URL(connectionString);
  return `${href}${href.includes('?') ? '&' : '?'}connection_limit=1&pool_timeout=1&application_name=${discordGuildId}`;
}

/** A place where both sides wait for each other. */
function meetingPoint(): () => Promise<void> {
  let missing = 2;
  let open = () => {};
  const everybodyIsHere = new Promise<void>((resolve) => { open = resolve; });
  return () => {
    if (--missing === 0) open();
    return everybodyIsHere;
  };
}

describe.skipIf(!isLocal)('calls that belong together', () => {
  const prisma = new PrismaClient();
  const smallPrisma = new PrismaClient({ datasourceUrl: withOneConnection(url) });
  const direct = createDirectClient(url, prisma);
  const smallDirect = createDirectClient(withOneConnection(url), smallPrisma);

  const cleanUp = () => prisma.discordCommunityProfile.deleteMany({ where: { discordGuildId } });
  beforeEach(cleanUp);
  afterAll(async () => {
    await cleanUp();
    await Promise.all([direct.$disconnect(), smallDirect.$disconnect()]);
  });

  /** What everybody else sees. */
  async function saved(): Promise<string[]> {
    const profiles = await prisma.discordCommunityProfile.findMany({ where: { discordGuildId }, orderBy: { discordUserId: 'asc' } });
    return profiles.map(({ discordUserId, xp }) => `${discordUserId} ${xp}`);
  }

  describe.each<[string, DatabaseClient, DatabaseClient]>([
    ['Prisma', prisma, smallPrisma],
    ['the direct client', direct, smallDirect],
  ])('with %s', (_name, db, small) => {
    const change = (client: Pick<DatabaseClient, 'discordCommunityProfile'>, discordUserId: string) =>
      client.discordCommunityProfile.updateMany({ where: profile(discordUserId), data: { xp: { increment: 1 } } });

    it('starts a call when somebody waits for it, and only once', async () => {
      const call = db.discordCommunityProfile.create({ data: profile('ann') });
      expect(await saved()).toEqual([]);
      expect(await call).toBe(await call);
      expect(await saved()).toEqual(['ann 0']);
    });

    it('runs a list of calls in one transaction', async () => {
      const [ann, count] = await db.$transaction([
        db.discordCommunityProfile.create({ data: profile('ann') }),
        db.discordCommunityProfile.count({ where: { discordGuildId } }),
      ]);
      expect([ann.discordUserId, count]).toEqual(['ann', 1]);
    });

    it('undoes the whole list if one call fails', async () => {
      const twice = [1, 2].map(() => db.discordCommunityProfile.create({ data: profile('ann') }));
      await expect(db.$transaction(twice)).rejects.toMatchObject({ code: 'P2002' });
      expect(await saved()).toEqual([]);
    });

    it('shows nobody else what a transaction has changed until it is done', async () => {
      await db.$transaction(async (transaction) => {
        await transaction.discordCommunityProfile.create({ data: profile('ann') });
        expect(await saved()).toEqual([]);
        expect(await db.discordCommunityProfile.count({ where: { discordGuildId } })).toBe(0);
      });
      expect(await saved()).toEqual(['ann 0']);
    });

    it('undoes a transaction that throws', async () => {
      const work = db.$transaction(async (transaction) => {
        await transaction.discordCommunityProfile.create({ data: profile('ann') });
        throw new Error('changed my mind');
      });
      await expect(work).rejects.toThrow('changed my mind');
      expect(await saved()).toEqual([]);
    });

    it('undoes a transaction that takes too long', async () => {
      const work = db.$transaction(async (transaction) => {
        await transaction.discordCommunityProfile.create({ data: profile('ann') });
        await new Promise((resolve) => { setTimeout(resolve, 300); });
        await transaction.discordCommunityProfile.create({ data: profile('ben') });
      }, { timeout: 100 });
      await expect(work).rejects.toMatchObject({ code: 'P2028' });
      expect(await saved()).toEqual([]);
    });

    it('undoes a transaction whose time is over while it waits for a lock', async () => {
      await prisma.discordCommunityProfile.create({ data: profile('ann') });
      // From here on the connection is open, so the next change gets to the lock in time.
      await change(small, 'ann');
      const answered = vi.fn();
      let failure: Promise<void> | undefined;
      await prisma.$transaction(async (transaction) => {
        await change(transaction, 'ann');
        const work = small.$transaction((waiting) => change(waiting, 'ann').then(answered), { timeout: 100 });
        failure = expect(work).rejects.toMatchObject({ code: 'P2028' });
        await new Promise((resolve) => { setTimeout(resolve, 300); });
      });
      await failure;
      expect(answered).not.toHaveBeenCalled();
      await change(small, 'ann');
      expect(await saved()).toEqual(['ann 3']);
    });

    it('takes no more calls after a transaction', async () => {
      const transaction = await db.$transaction(async (inside) => inside);
      await expect(transaction.discordCommunityProfile.create({ data: profile('ann') })).rejects.toMatchObject({ code: 'P2028' });
      expect(await saved()).toEqual([]);
    });

    it('lets one of two transactions fail that contradict each other', async () => {
      const bothHaveRead = meetingPoint();
      const add = (discordUserId: string) => db.$transaction(async (transaction) => {
        await transaction.discordCommunityProfile.count({ where: { discordGuildId } });
        await bothHaveRead();
        await transaction.discordCommunityProfile.create({ data: profile(discordUserId) });
      }, { isolationLevel: 'Serializable' });
      const results = await Promise.allSettled([add('ann'), add('ben')]);
      expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
      expect(results.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { code: 'P2034' } });
      expect(await saved()).toHaveLength(1);
    });

    it('lets one of two transactions fail that wait for each other', async () => {
      await db.discordCommunityProfile.createMany({ data: [profile('ann'), profile('ben')] });
      const bothHoldOne = meetingPoint();
      const changeBoth = (first: string, second: string) => db.$transaction(async (transaction) => {
        await change(transaction, first);
        await bothHoldOne();
        await change(transaction, second);
      });
      const results = await Promise.allSettled([changeBoth('ann', 'ben'), changeBoth('ben', 'ann')]);
      expect(results.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { name: 'PrismaClientUnknownRequestError' } });
      expect(await saved()).toEqual(['ann 1', 'ben 1']);
    });

    it('goes on reading while a change waits for a lock', async () => {
      await db.discordCommunityProfile.create({ data: profile('ann') });
      let waiting: Promise<unknown> | undefined;
      await db.$transaction(async (transaction) => {
        await change(transaction, 'ann');
        waiting = change(db, 'ann').then();
        const reads = Array.from({ length: 8 }, () => db.discordCommunityProfile.findFirst({ where: { discordGuildId } }));
        expect((await Promise.all(reads)).map((row) => row?.xp)).toEqual(Array(8).fill(0));
      });
      await waiting;
      expect(await saved()).toEqual(['ann 2']);
    });

    it('gives up if no connection gets free in time', async () => {
      const started = meetingPoint();
      const finished = meetingPoint();
      const long = small.$transaction(async (transaction) => {
        await change(transaction, 'ann');
        await started();
        await finished();
      });
      await started();
      await expect(small.$transaction(async () => {}, { maxWait: 100 })).rejects.toMatchObject({ code: 'P2028' });
      await expect(small.discordCommunityProfile.create({ data: profile('ann') })).rejects.toMatchObject({ code: 'P2024' });
      await finished();
      await long;
      await small.discordCommunityProfile.create({ data: profile('ann') });
      expect(await saved()).toEqual(['ann 0']);
    });

    it('fails when its connection is lost, and goes on with a new one', async () => {
      const work = small.$transaction(async (transaction) => {
        await transaction.discordCommunityProfile.create({ data: profile('ann') });
        const [{ pid }] = await transaction.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
        await prisma.$queryRaw`SELECT pg_terminate_backend(${pid}::int, 1000)`;
        await transaction.discordCommunityProfile.create({ data: profile('ben') });
      });
      await expect(work).rejects.toMatchObject({ code: 'P1017' });
      expect(await saved()).toEqual([]);
      await vi.waitFor(() => small.discordCommunityProfile.create({ data: profile('ann') }));
      expect(await saved()).toEqual(['ann 0']);
    });
  });

  it('refuses an unknown isolation level', async () => {
    const work = direct.$transaction((transaction) => transaction.discordCommunityProfile.create({ data: profile('ann') }), { isolationLevel: 'Snapshot' as never });
    await expect(work).rejects.toThrow('Snapshot');
    expect(await saved()).toEqual([]);
  });

  /** The connections of the small direct client. */
  async function openConnections(): Promise<number[]> {
    await smallPrisma.$disconnect();
    const rows = await prisma.$queryRaw<{ pid: number }[]>`SELECT pid FROM pg_stat_activity WHERE application_name = ${discordGuildId} ORDER BY pid`;
    return rows.map(({ pid }) => pid);
  }

  it('replaces connections of the direct client after five idle minutes', async () => {
    const readAndWrite = () => Promise.all([smallDirect.discordCommunityProfile.count(), smallDirect.$queryRaw`SELECT 1`]);
    await readAndWrite();
    const before = await openConnections();
    await readAndWrite();
    expect(await openConnections()).toEqual(before);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 301_000 });
    await readAndWrite().finally(() => vi.useRealTimers());
    await vi.waitFor(async () => {
      const after = await openConnections();
      expect(after).toHaveLength(2);
      expect(after.filter((pid) => before.includes(pid))).toEqual([]);
    });
  });

  it('keeps a script running until the direct client is disconnected, but not while it is idle', async () => {
    const openSockets = () => process.getActiveResourcesInfo().filter((name) => name === 'TCPSocketWrap').length;
    const client = createDirectClient(url, new PrismaClient());
    const before = openSockets();
    await client.discordCommunityProfile.count();
    expect(openSockets()).toBe(before);
    const end = client.$disconnect();
    expect(openSockets()).toBe(before + 1);
    await end;
  });

  describe('forms that the direct client does not know', () => {
    type Client = Pick<DatabaseClient, 'discordCommunityProfile' | 'supportTicket'>;
    const where = { discordGuildId };

    it.each<[string, (db: Client) => Promise<unknown>, unknown]>([
      ['aggregate', (db) => db.discordCommunityProfile.aggregate({ where, _max: { xp: true } }), { _max: { xp: 5 } }],
      ['a limit', (db) => db.discordCommunityProfile.updateMany({ where, data: { xp: 5 }, limit: 1 }), { count: 1 }],
      ['one more value for a list', (db) => db.supportTicket.updateMany({ where: { id: 'nobody' }, data: { sensitivityFlags: { push: 'x' } } }), { count: 0 }],
      ['groups with a condition', (db) => db.discordCommunityProfile.groupBy({ by: ['xp'], where, having: { xp: { gt: 5 } } }), []],
      ['a part of the groups', (db) => db.discordCommunityProfile.groupBy({ by: ['xp'], where, orderBy: { xp: 'asc' }, take: 0 }), []],
      ['the last rows', (db) => db.discordCommunityProfile.findMany({ where, take: -1, select: { xp: true } }), [{ xp: 5 }]],
      ['a cursor in an order by values that can be missing', async (db) =>
        (await db.discordCommunityProfile.findMany({ where, orderBy: { dailyXpDate: 'asc' }, cursor: { discordGuildId_discordUserId: profile('ann') } })).length, 1],
    ])('go to Prisma, except in a transaction: %s', async (_name, ask, answer) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await direct.discordCommunityProfile.create({ data: { ...profile('ann'), xp: 5 } });
      expect(await ask(direct)).toEqual(answer);
      expect(warn).toHaveBeenCalledOnce();
      warn.mockRestore();
      await expect(direct.$transaction((transaction) => ask(transaction))).rejects.toThrow(UnsupportedQuery);
    });

    it('never delete every row because of a misspelled argument', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await direct.discordCommunityProfile.create({ data: profile('ann') });
      const deletion = (db: Client) => db.discordCommunityProfile.deleteMany({ wher: { id: 'nobody' } } as never);
      await expect(deletion(direct)).rejects.toThrow('Unknown argument `wher`');
      await expect(direct.$transaction((transaction) => deletion(transaction))).rejects.toThrow(UnsupportedQuery);
      expect(await saved()).toEqual(['ann 0']);
      warn.mockRestore();
    });
  });
});
