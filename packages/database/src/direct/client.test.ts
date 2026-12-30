import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, describe, expect, it } from 'vitest';
import { createDirectClient, type DatabaseClient } from './client';

/**
 * These tests ask Prisma and the direct client the same and compare the answers. They need a migrated database on this
 * machine in DATABASE_URL and leave nothing behind, because everything happens in transactions that are rolled back. In a
 * transaction the direct client can't hand a call over to Prisma, so a form that it doesn't know would fail here.
 */
const given = process.env.DATABASE_URL ?? 'postgresql://nowhere';
const isLocal = ['localhost', '127.0.0.1'].includes(new URL(given).hostname);
/** The clients are created even if the tests are skipped. They don't connect then, but would warn about some addresses. */
const url = isLocal ? given : 'postgresql://localhost';

type Database = Prisma.TransactionClient;
type Work = (db: Database) => Promise<unknown>;

class RolledBack extends Error {}

const day = (number: number) => new Date(Date.UTC(2026, 0, number, 12, 30, 15, 250));

async function createWorld(db: Database): Promise<void> {
  await db.season.create({ data: { id: 'season', name: 'Season', startsAt: day(1), endsAt: day(90), features: ['a', { b: 0.1 }] } });
  await db.zone.createMany({
    data: [
      { id: 'town', name: 'Town', travelCost: 0, isStarter: true, zoneType: 'town', seasonId: 'season' },
      { id: 'forest', name: 'Forest', travelCost: 50, difficulty: 2, zoneExitChance: 0.125, ambientTexts: ['wind', 'a "loud" owl \\ é'] },
      { id: 'cave', name: 'Cave_100%', travelCost: 75, difficulty: 3, description: 'dark, {and} "wet"', explorationTiers: { 1: 0.25 } },
    ],
  });
  await db.zoneConnection.createMany({
    data: [
      { id: 'town-forest', fromId: 'town', toId: 'forest' },
      { id: 'forest-town', fromId: 'forest', toId: 'town' },
      { id: 'forest-cave', fromId: 'forest', toId: 'cave', explorationThreshold: 0.3 },
    ],
  });
  await db.account.createMany({
    data: [
      { id: 'account-1', email: 'direct-1@example.test', passwordHash: 'hash' },
      { id: 'account-2', email: 'direct-2@example.test', passwordHash: 'hash', role: 'admin', premiumExpiresAt: day(20) },
    ],
  });
  await db.player.createMany({
    data: [
      { id: 'ann', username: 'Ann', accountId: 'account-1', gold: 300, characterXp: 9_007_199_254_740_993n, currentZoneId: 'town', homeTownId: 'town', createdAt: day(1) },
      { id: 'ben', username: 'ben', accountId: 'account-1', seasonId: 'season', gold: 100, currentZoneId: 'forest', homeTownId: 'town', createdAt: day(2), lastActiveAt: day(9) },
      { id: 'cleo', username: 'Cleo', accountId: 'account-2', gold: 200, isBot: true, createdAt: day(3), lastActiveAt: day(5), attributes: { luck: 3 } },
    ],
  });
  await db.turnBank.create({ data: { playerId: 'ann', currentTurns: 1000, lastRegenAt: day(4) } });
  await db.playerSkill.createMany({
    data: [
      { id: 'ann-mining', playerId: 'ann', skillType: 'mining', level: 5, xp: 1234n },
      { id: 'ann-smithing', playerId: 'ann', skillType: 'smithing', level: 2 },
      { id: 'ben-mining', playerId: 'ben', skillType: 'mining', level: 9 },
    ],
  });
  await db.itemTemplate.createMany({
    data: [
      { id: 'sword', name: 'Sword', itemType: 'weapon', slot: 'main_hand', tier: 2, baseStats: { attack: 12.5 }, sellPrice: 40 },
      { id: 'ore', name: 'Ore', itemType: 'material', stackable: true, consumableEffect: { heals: [1, 2.5, 1e21] } },
    ],
  });
  await db.item.createMany({
    data: [
      { id: 'item-1', templateId: 'sword', ownerId: 'ann', rarity: 'rare', currentDurability: 87.25, maxDurability: 100, createdAt: day(5) },
      { id: 'item-2', templateId: 'ore', ownerId: 'ann', quantity: 7, inStash: true, createdAt: day(6) },
      { id: 'item-3', templateId: 'ore', ownerId: 'ann', quantity: 3, createdAt: day(7) },
      { id: 'item-4', templateId: 'sword', ownerId: 'ben', bonusStats: { crit: 0.05 }, createdAt: day(8) },
    ],
  });
  await db.playerEquipment.createMany({
    data: [{ playerId: 'ann', slot: 'main_hand', itemId: 'item-1' }, { playerId: 'ann', slot: 'head' }],
  });
  await db.mobTemplate.create({
    data: { id: 'wolf', name: 'Wolf', zoneId: 'forest', hp: 30, accuracy: 5, defence: 2, evasion: 4, damageMin: 1, damageMax: 6, xpReward: 12 },
  });
  await db.dropTable.createMany({
    data: [
      { id: 'drop-1', mobTemplateId: 'wolf', itemTemplateId: 'ore', dropChance: 0.35, maxQuantity: 3 },
      { id: 'drop-2', mobTemplateId: 'wolf', itemTemplateId: 'sword', dropChance: '0.0125' },
    ],
  });
  await db.guild.create({
    data: { id: 'guild', name: 'Direct Guild', tag: 'DRCT', leaderId: 'ann', xp: 5n, members: { create: { playerId: 'ann', role: 'leader' } } },
  });
  await db.discordCommunityProfile.create({ data: { id: 'profile', discordUserId: 'u', discordGuildId: 'g', dailyXpDate: new Date('2026-01-31') } });
  await db.supportTicket.create({
    data: {
      id: 'ticket', publicId: 'DIRECT-1', source: 'app', privacy: 'private', category: 'bug', area: 'combat', title: 'Title', description: 'Text',
      reporterAccountId: 'account-1', reporterDisplayName: 'Ann', realmLabel: 'Main', sensitivityFlags: ['a b', 'c,"d"', '\\', ''],
    },
  });
}

const MADE_UP_ID = /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|c[0-9a-z]{24})$/;

/** Shows the types and the order of fields as well. Ids and times that were made up in this run all look the same. */
function show(value: unknown): unknown {
  if (value instanceof Date) return Math.abs(value.getTime() - Date.now()) < 60_000 ? 'Date: now' : `Date: ${value.toISOString()}`;
  if (Prisma.Decimal.isDecimal(value)) return `Decimal: ${value.toString()}`;
  if (typeof value === 'bigint') return `BigInt: ${value}`;
  if (typeof value === 'string') return MADE_UP_ID.test(value) ? 'made-up id' : value;
  if (Array.isArray(value)) return value.map(show);
  if (typeof value === 'object' && value !== null) return Object.entries(value).map(([name, item]) => [name, show(item)]);
  return value;
}

function showError(error: unknown): unknown {
  const { constructor, code, meta } = error as Prisma.PrismaClientKnownRequestError;
  return { error: constructor.name, code, meta };
}

describe.skipIf(!isLocal)('the direct client', () => {
  const viaPrisma = new PrismaClient();
  const direct = createDirectClient(url, viaPrisma);

  afterAll(() => direct.$disconnect());

  async function ask(client: DatabaseClient, work: Work): Promise<unknown> {
    let answer: unknown;
    try {
      await client.$transaction(async (db) => {
        await createWorld(db);
        answer = show(await work(db));
        throw new RolledBack();
      }, { timeout: 20_000 });
    } catch (error) {
      if (!(error instanceof RolledBack)) answer = showError(error);
    }
    return answer;
  }

  function sameAnswers(cases: Record<string, Work>): void {
    it.each(Object.entries(cases))('%s', async (_name, work) => {
      const expected = await ask(viaPrisma, work);
      expect(await ask(direct, work)).toEqual(expected);
    });
  }

  describe('finds rows like Prisma', () => {
    sameAnswers({
      'by its id': (db) => db.player.findUnique({ where: { id: 'ann' } }),
      'by another unique column': (db) => db.account.findUnique({ where: { email: 'direct-2@example.test' } }),
      'by several columns that are unique together': (db) =>
        db.playerSkill.findUnique({ where: { playerId_skillType: { playerId: 'ann', skillType: 'mining' } } }),
      'by a key of several columns': (db) => db.playerEquipment.findUnique({ where: { playerId_slot: { playerId: 'ann', slot: 'head' } } }),
      'by a unique column and more': (db) =>
        Promise.all([5, 6].map((level) => db.playerSkill.findUnique({ where: { id: 'ann-mining', level: { lt: level } } }))),
      'that are missing': (db) => Promise.all([
        db.player.findUnique({ where: { id: 'nobody' } }),
        db.player.findFirst({ where: { username: 'nobody' } }),
        db.player.findMany({ where: { username: 'nobody' } }),
      ]),
      'that must exist': (db) => db.player.findUniqueOrThrow({ where: { id: 'ann' }, select: { gold: true } }),
      'with some columns': (db) => db.player.findFirst({ where: { id: 'ann' }, select: { gold: true, id: true, username: false } }),
      'with every kind of column': (db) => Promise.all([
        db.season.findUnique({ where: { id: 'season' } }),
        db.zone.findMany({ where: { id: { in: ['town', 'forest', 'cave'] } }, orderBy: { id: 'asc' } }),
        db.itemTemplate.findMany({ where: { id: { in: ['sword', 'ore'] } }, orderBy: { id: 'asc' } }),
        db.item.findMany({ where: { ownerId: 'ann' }, orderBy: { id: 'asc' } }),
        db.dropTable.findMany({ where: { mobTemplateId: 'wolf' }, orderBy: { id: 'asc' } }),
        db.supportTicket.findUnique({ where: { id: 'ticket' } }),
        db.discordCommunityProfile.findUnique({ where: { id: 'profile' } }),
      ]),
    });
  });

  describe('finds related rows like Prisma', () => {
    sameAnswers({
      'of one row': (db) => db.player.findUnique({
        where: { id: 'ann' },
        include: { turnBank: true, currentZone: { select: { name: true } }, skills: { orderBy: { level: 'asc' } }, equipment: { include: { item: true }, orderBy: { slot: 'asc' } } },
      }),
      'of many rows': (db) => db.player.findMany({
        where: { id: { in: ['ann', 'ben', 'cleo'] } },
        orderBy: { id: 'asc' },
        select: { id: true, turnBank: true, season: true, homeTown: { select: { id: true } }, items: { orderBy: { id: 'desc' }, select: { template: { select: { name: true } } } } },
      }),
      'of rows without partners': (db) => db.player.findUnique({ where: { id: 'cleo' }, select: { turnBank: true, season: true, items: true, guildMember: { include: { guild: true } } } }),
      'over several steps': (db) => db.account.findUnique({
        where: { id: 'account-1' },
        select: { players: { orderBy: { id: 'asc' }, select: { currentZone: { select: { connectionsFrom: { orderBy: { id: 'asc' }, include: { toZone: { select: { id: true, mobs: { select: { id: true } } } } } } } } } } },
      }),
      'with a condition': (db) => db.player.findMany({
        where: { accountId: 'account-1' },
        orderBy: { id: 'asc' },
        select: { items: { where: { template: { stackable: true }, quantity: { gt: 3 } }, select: { id: true } } },
      }),
      'but only some for each row': (db) => Promise.all([
        db.player.findMany({ where: { accountId: 'account-1' }, orderBy: { id: 'asc' }, select: { items: { take: 1, orderBy: { createdAt: 'desc' }, select: { id: true } } } }),
        db.player.findUnique({ where: { id: 'ann' }, select: { items: { take: 1, skip: 1, orderBy: { createdAt: 'desc' }, select: { id: true } } } }),
      ]),
      'and counts them': (db) => Promise.all([
        db.player.findUnique({ where: { id: 'ann' }, select: { _count: { select: { items: true, skills: { where: { level: { gte: 5 } } } } } } }),
        db.guild.findUnique({ where: { id: 'guild' }, include: { _count: true } }),
      ]),
    });
  });

  const names = async (db: Database, where: Prisma.PlayerWhereInput) =>
    (await db.player.findMany({ where: { AND: [{ id: { in: ['ann', 'ben', 'cleo'] } }, where] }, orderBy: { id: 'asc' }, select: { id: true } })).map(({ id }) => id);
  const allNames = (...conditions: Prisma.PlayerWhereInput[]): Work => (db) => Promise.all(conditions.map((where) => names(db, where)));

  describe('understands conditions like Prisma', () => {
    sameAnswers({
      numbers: allNames({ gold: 100 }, { gold: { equals: 100 } }, { gold: { not: 100 } }, { gold: { lt: 200 } }, { gold: { lte: 200 } }, { gold: { gt: 200 } }, { gold: { gte: 200, lt: 300 } }),
      'large numbers': allNames({ characterXp: 9_007_199_254_740_993n }, { characterXp: { gt: 5 } }),
      text: allNames({ username: 'Ann' }, { username: { contains: 'n' } }, { username: { startsWith: 'B' } }, { username: { endsWith: 'o' } }),
      'text without regard to case': allNames(
        { username: { equals: 'ANN', mode: 'insensitive' } }, { username: { contains: 'N', mode: 'insensitive' } }, { username: { startsWith: 'B', mode: 'insensitive' } }),
      'text with special characters': (db) => Promise.all(['_', '%', '100%', '\\', "'"].map((part) =>
        db.zone.findMany({ where: { id: { in: ['town', 'cave'] }, name: { contains: part } }, select: { id: true } }))),
      'lists of values': allNames({ id: { in: [] } }, { id: { notIn: [] } }, { gold: { in: [100, 200] } }, { gold: { notIn: [100, 200] } }, { seasonId: { in: ['season'] } }, { seasonId: { notIn: ['x'] } }),
      'missing values': allNames({ seasonId: null }, { seasonId: { not: null } }, { seasonId: { equals: null } }, { seasonId: { not: 'x' } }, { seasonId: undefined }),
      times: allNames({ createdAt: day(2) }, { createdAt: { gt: day(1), lte: day(3) } }, { lastActiveAt: { lt: day(6) } }, { createdAt: { gte: day(2).toISOString() } }),
      'yes and no': allNames({ isBot: true }, { isBot: { not: true } }),
      fractions: (db) => Promise.all([
        db.dropTable.findMany({ where: { mobTemplateId: 'wolf', dropChance: { gt: 0.1 } }, select: { id: true } }),
        db.dropTable.findMany({ where: { mobTemplateId: 'wolf', dropChance: new Prisma.Decimal('0.0125') }, select: { id: true } }),
        db.item.findMany({ where: { ownerId: 'ann', currentDurability: { gte: 87.25 } }, select: { id: true } }),
      ]),
      'AND, OR and NOT': allNames(
        { AND: { gold: 100 } }, { AND: [] }, { AND: [{ gold: { gt: 100 } }, { isBot: false }] },
        { OR: [{ gold: 100 }, { isBot: true }] }, { OR: [{ gold: 100 }, { gold: undefined }] }, { gold: 100, OR: [{ isBot: true }, { gold: { lt: 200 } }] },
        { NOT: { gold: 100 } }, { NOT: [] }, { NOT: [{ gold: 100 }, { isBot: true }] }, { NOT: { gold: 300, isBot: true } }, { NOT: { seasonId: 'season' } }),
      'an empty OR': (db) => Promise.all(
        ([{ OR: [] }, { OR: [{}] }, { gold: 100, OR: [] }, { AND: [{ gold: 100, OR: [] }] }, { NOT: { OR: [] } }, { items: { some: { OR: [] } } }] satisfies Prisma.PlayerWhereInput[])
          .map((where) => db.player.findMany({ where, orderBy: { id: 'asc' }, select: { id: true } }))),
      'one related row': allNames(
        { turnBank: { currentTurns: 1000 } }, { turnBank: { is: { currentTurns: 1000 } } }, { turnBank: { is: {} } }, { turnBank: null }, { turnBank: { is: null } },
        { currentZone: { zoneType: 'town' } }, { currentZone: {} }, { currentZone: { name: undefined } }, { currentZone: null }),
      'many related rows': allNames(
        { items: { some: {} } }, { items: { none: {} } }, { items: { every: {} } }, { items: { some: { quantity: { gt: 5 } } } }, { items: { none: { quantity: { gt: 5 } } } },
        { items: { every: { template: { itemType: 'weapon' } } } }, { items: { some: { template: { name: 'Ore' } }, none: { rarity: 'epic' } } }),
    });
  });

  describe('orders and cuts like Prisma', () => {
    const where = { id: { in: ['ann', 'ben', 'cleo'] } };
    const select = { id: true };
    sameAnswers({
      'by columns': (db) => Promise.all([
        db.player.findMany({ where, select, orderBy: { gold: 'desc' } }),
        db.player.findMany({ where, select, orderBy: [{ isBot: 'desc' }, { gold: 'asc' }] }),
        db.player.findMany({ where, select, orderBy: [{ isBot: undefined }, { gold: 'asc' }] }),
        db.player.findFirst({ where, select, orderBy: { gold: 'desc' } }),
      ]),
      'with missing values': (db) => Promise.all([
        db.player.findMany({ where, select, orderBy: { lastActiveAt: 'asc' } }),
        db.player.findMany({ where, select, orderBy: { lastActiveAt: 'desc' } }),
        db.player.findMany({ where, select, orderBy: { lastActiveAt: { sort: 'desc', nulls: 'last' } } }),
        db.player.findMany({ where, select, orderBy: { lastActiveAt: { sort: 'asc', nulls: 'first' } } }),
      ]),
      'by a related row': (db) => db.player.findMany({ where, select, orderBy: [{ currentZone: { name: 'desc' } }, { id: 'asc' }] }),
      'with take and skip': (db) => Promise.all([
        db.player.findMany({ where, select, orderBy: { id: 'asc' }, take: 2 }),
        db.player.findMany({ where, select, orderBy: { id: 'asc' }, skip: 1 }),
        db.player.findMany({ where, select, orderBy: { id: 'asc' }, skip: 1, take: 1 }),
        db.player.findMany({ where, select, take: 0 }),
        db.player.findFirst({ where, select, orderBy: { id: 'asc' }, skip: 1 }),
      ]),
      'from a cursor on': (db) => Promise.all([
        db.player.findMany({ where, select, orderBy: { gold: 'desc' }, cursor: { id: 'cleo' } }),
        db.player.findMany({ where, select, orderBy: [{ isBot: 'asc' }, { id: 'desc' }], cursor: { id: 'ben' }, skip: 1, take: 2 }),
        db.player.findMany({ where, select, cursor: { id: 'ben' } }),
        db.player.findMany({ where, select, cursor: { id: 'nobody' }, orderBy: { id: 'asc' } }),
      ]),
      'without repetitions': (db) => Promise.all([
        db.item.findMany({ where: { ownerId: 'ann' }, distinct: ['templateId'], orderBy: { id: 'asc' }, select }),
        db.item.findMany({ where: { ownerId: 'ann' }, distinct: ['templateId'], orderBy: { id: 'asc' }, select: { quantity: true }, skip: 1 }),
        db.item.findFirst({ where: { ownerId: 'ann' }, distinct: ['templateId'], orderBy: { id: 'desc' }, select }),
      ]),
    });
  });

  describe('counts and adds up like Prisma', () => {
    sameAnswers({
      rows: (db) => Promise.all([
        db.item.count({ where: { ownerId: 'ann' } }),
        db.item.count({ where: { owner: { username: 'ben' } } }),
        db.zone.count({ where: undefined }),
        db.zone.count(),
      ]),
      'fractions, with 16 digits': async (db) => {
        await db.$executeRaw`UPDATE items SET current_durability = 0.30000000000000004 WHERE id = 'item-1'`;
        return [
          await db.item.findUnique({ where: { id: 'item-1' }, select: { currentDurability: true } }),
          await db.item.groupBy({ by: ['ownerId'], where: { id: 'item-1' }, _sum: { currentDurability: true }, _max: { currentDurability: true } }),
        ];
      },
      'groups of rows': (db) => Promise.all([
        db.item.groupBy({ by: ['templateId'], where: { ownerId: 'ann' }, _count: true, orderBy: { templateId: 'asc' } }),
        db.item.groupBy({ by: ['ownerId', 'inStash'], where: { ownerId: { in: ['ann', 'ben'] } }, _count: { _all: true }, _sum: { quantity: true, maxDurability: true }, orderBy: [{ ownerId: 'asc' }, { inStash: 'asc' }] }),
        db.item.groupBy({ by: 'ownerId', where: { ownerId: 'ann' }, _count: { currentDurability: true }, _max: { createdAt: true, quantity: true }, _min: { rarity: true } }),
        db.item.groupBy({ _sum: { currentDurability: true }, by: ['inStash'], where: { ownerId: 'ann' }, orderBy: { inStash: 'asc' } }),
        db.playerSkill.groupBy({ by: ['skillType'], where: { playerId: { in: ['ann', 'ben'] } }, _sum: { xp: true }, orderBy: { skillType: 'asc' } }),
        db.dropTable.groupBy({ by: ['mobTemplateId'], where: { mobTemplateId: 'wolf' }, _sum: { dropChance: true }, _max: { dropChance: true } }),
        db.item.groupBy({ by: ['ownerId'], where: { ownerId: 'nobody' }, _sum: { quantity: true } }),
      ]),
    });
  });

  describe('creates rows like Prisma', () => {
    sameAnswers({
      'with defaults': (db) => Promise.all([
        db.player.create({ data: { username: 'New', accountId: 'account-2', seasonId: 'season' } }),
        db.playerZoneExploration.create({ data: { playerId: 'ann', zoneId: 'cave' } }),
        db.combatTemplate.create({ data: { playerId: 'ann', name: 'Plan' } }),
        db.activityLog.create({ data: { playerId: 'ann', activityType: 'rest', turnsSpent: 1, result: {} } }),
      ]),
      'with a number from the database': async (db) => {
        const first = await db.rouletteRound.create({ data: {} });
        const second = await db.rouletteRound.create({ data: {} });
        return second.spinNumber - first.spinNumber;
      },
      'with some columns of the answer': (db) => db.turnBank.create({ data: { playerId: 'ben' }, select: { currentTurns: true } }),
      'with related rows in the answer': (db) => db.item.create({ data: { templateId: 'ore', ownerId: 'ben' }, include: { template: true, owner: { select: { username: true, skills: true } } } }),
      'together with rows of other tables': (db) => db.player.create({
        data: { username: 'New', accountId: 'account-2', seasonId: 'season', turnBank: { create: {} }, skills: { create: [{ skillType: 'a' }, { skillType: 'b', level: 3 }] } },
        select: { username: true, turnBank: { select: { currentTurns: true } }, skills: { orderBy: { skillType: 'asc' }, select: { skillType: true, level: true, xp: true } }, _count: { select: { skills: true } } },
      }),
      'together with the row that it belongs to': async (db) => {
        const player = await db.player.create({
          data: { username: 'Bot', isBot: true, account: { create: { email: 'direct-3@example.test', passwordHash: 'none' } }, stats: { create: { totalCrafts: 1 } } },
        });
        return [player, await db.account.findUnique({ where: { id: player.accountId } }), await db.playerStats.findUnique({ where: { playerId: player.id } })];
      },
      'with unusual numbers': (db) => Promise.all([
        db.activityLog.create({
          data: { playerId: 'ann', activityType: 'x', turnsSpent: 3.99, result: [0.1 + 0.2, 1 / 3, -2 / 3, 1e-7, 123456789.12345679, 12345678901234567890, 5e-324, 1.7976931348623157e308, -0, 100] },
        }),
        db.zone.create({ data: { name: 'A', travelCost: -1.99, zoneExitChance: 0.1 + 0.2 } }),
      ]),
      'with numbers that are none': (db) => db.item.create({ data: { templateId: 'ore', ownerId: 'ben', currentDurability: NaN, maxDurability: Infinity } }),
      'with values that JSON does not know': async (db) => {
        const list = [new Prisma.Decimal('1.50'), 5n, day(1), Buffer.from('ab'), NaN];
        const { id } = await db.activityLog.create({ data: { playerId: 'ann', activityType: 'x', turnsSpent: 0, result: { list, nothing: undefined } as never } });
        return db.$queryRaw`SELECT result::text FROM activity_logs WHERE id = ${id}`;
      },
      'with special text': (db) => db.activityLog.create({
        data: { playerId: 'ann', activityType: 'ü€😀', turnsSpent: 0, result: { 'a"b\\': 'line\nbreak\t', list: [null, true, '{}'], date: day(1).toISOString() } },
      }),
      'with empty JSON values': (db) => Promise.all([
        db.zone.create({ data: { name: 'A', travelCost: 1, ambientTexts: Prisma.DbNull, environmentalTexts: Prisma.JsonNull } }),
        db.zone.findMany({ where: { id: 'town' }, select: { ambientTexts: true } }),
      ]),
      'many at once': async (db) => {
        const result = await db.supportTicketEvent.createMany({ data: [{ ticketId: 'ticket', eventType: 'a' }, { ticketId: 'ticket', eventType: 'b', note: 'text', metadata: [0.1 + 0.2] }] });
        return [result, await db.supportTicketEvent.findMany({ where: { ticketId: 'ticket' }, orderBy: { eventType: 'asc' } })];
      },
      'many at once, some with fewer columns': async (db) => [
        await db.item.createMany({ data: [{ id: 'x-1', templateId: 'ore', ownerId: 'ben' }, { id: 'x-2', templateId: 'ore', ownerId: 'ben', quantity: 5, bonusStats: { a: 1 } }] }),
        await db.itemTemplate.createMany({ data: [{ id: 'y-1', name: 'A', itemType: 'x' }, { id: 'y-2', name: 'B', itemType: 'x', baseStats: [1] }] }),
        await db.item.findMany({ where: { id: { startsWith: 'x-' } }, orderBy: { id: 'asc' } }),
        await db.itemTemplate.findMany({ where: { id: { startsWith: 'y-' } }, orderBy: { id: 'asc' } }),
      ],
      'many at once with lists of their own': async (db) => {
        const ticket = await db.supportTicket.findUniqueOrThrow({ where: { id: 'ticket' } });
        const more = ['1', '2'].map((id) => ({ ...ticket, id, publicId: `DIRECT-${id}0`, attachmentMetadata: { id }, duplicateTicketIds: [id, 'a,b', '"{}"'] }));
        await db.supportTicket.createMany({ data: more });
        return db.supportTicket.findMany({ where: { id: { in: ['1', '2'] } }, orderBy: { id: 'asc' } });
      },
      'many at once, without those that exist': async (db) => [
        await db.playerSkill.createMany({ data: [{ playerId: 'ann', skillType: 'mining' }, { playerId: 'ann', skillType: 'fishing' }], skipDuplicates: true }),
        await db.playerSkill.findMany({ where: { playerId: 'ann' }, orderBy: { skillType: 'asc' } }),
      ],
      'none at all': (db) => Promise.all([db.item.createMany({ data: [] }), db.item.createManyAndReturn({ data: [] })]),
      'many at once and returns them': (db) => db.item.createManyAndReturn({
        data: [{ templateId: 'ore', ownerId: 'ben', quantity: 1 }, { templateId: 'ore', ownerId: 'ben', quantity: 2 }], select: { quantity: true, template: { select: { name: true } } },
      }),
      'with enums': (db) => db.combatTemplate.create({
        data: { playerId: 'ann', name: 'Plan', slots: { create: [{ sortOrder: 1, actionId: 'a', conditionType: 'resource_below', resource: 'hp', threshold: 30 }, { sortOrder: 2, actionId: 'b' }] } },
        include: { slots: { orderBy: { sortOrder: 'asc' } } },
      }),
    });
  });

  describe('changes rows like Prisma', () => {
    sameAnswers({
      'to other values': (db) => db.player.update({ where: { id: 'ann' }, data: { gold: 1, username: { set: 'Anna' }, lastActiveAt: day(3), seasonId: null, attributes: { luck: 1 }, characterXp: 2n ** 60n } }),
      'by calculation': (db) => db.player.update({
        where: { id: 'ann' }, data: { gold: { increment: 5 }, currentHp: { decrement: 7 }, characterXp: { increment: 10 }, currentMana: { multiply: 3 }, currentStamina: { divide: 3 } },
        select: { gold: true, currentHp: true, characterXp: true, currentMana: true, currentStamina: true },
      }),
      'by calculation with fractions': (db) => Promise.all([
        db.item.update({ where: { id: 'item-1' }, data: { currentDurability: { decrement: 0.75 } }, select: { currentDurability: true } }),
        db.dropTable.update({ where: { id: 'drop-1' }, data: { dropChance: { increment: 0.1 } }, select: { dropChance: true } }),
        db.item.update({ where: { id: 'item-2' }, data: { currentDurability: { increment: 1 } }, select: { currentDurability: true } }),
      ]),
      'only under a condition': (db) => db.player.update({ where: { id: 'ann', gold: { gte: 300 } }, data: { gold: { decrement: 300 } }, select: { gold: true } }),
      'and notes the time': async (db) => {
        const old = { createdAt: day(1), updatedAt: day(1) };
        await db.combatTemplate.createMany({ data: ['a', 'b', 'c', 'd'].map((id) => ({ id, playerId: 'ann', name: id, ...old })) });
        await db.combatTemplate.update({ where: { id: 'a' }, data: { name: 'x' } });
        await db.combatTemplate.update({ where: { id: 'b' }, data: {} });
        await db.combatTemplate.updateMany({ where: { id: 'c' }, data: { name: 'x' } });
        await db.combatTemplate.update({ where: { id: 'd' }, data: { name: 'x', updatedAt: day(2) } });
        return db.combatTemplate.findMany({ where: { playerId: 'ann' }, orderBy: { id: 'asc' } });
      },
      'without a change': (db) => Promise.all([
        db.turnBank.update({ where: { playerId: 'ann' }, data: { currentTurns: undefined } }),
        db.turnBank.updateMany({ where: { playerId: 'ann' }, data: {} }),
      ]),
      'and returns related rows': (db) => db.playerEquipment.update({ where: { playerId_slot: { playerId: 'ann', slot: 'head' } }, data: { itemId: 'item-3' }, include: { item: { include: { template: true } } } }),
      'with lists and empty values': (db) => Promise.all([
        db.supportTicket.update({ where: { id: 'ticket' }, data: { sensitivityFlags: ['x'], duplicateTicketIds: { set: ['1', '2'] }, attachmentMetadata: Prisma.JsonNull }, select: { sensitivityFlags: true, duplicateTicketIds: true, attachmentMetadata: true } }),
        db.itemTemplate.update({ where: { id: 'ore' }, data: { consumableEffect: Prisma.DbNull }, select: { consumableEffect: true } }),
        db.discordCommunityProfile.update({ where: { id: 'profile' }, data: { dailyXpDate: new Date('2026-02-01T23:59:00Z') }, select: { dailyXpDate: true } }),
      ]),
      'many at once': async (db) => [
        await db.item.updateMany({ where: { ownerId: 'ann', template: { stackable: true } }, data: { quantity: { increment: 1 }, inStash: false } }),
        await db.item.updateMany({ where: { ownerId: 'nobody' }, data: { quantity: 0 } }),
        await db.item.findMany({ where: { ownerId: 'ann' }, orderBy: { id: 'asc' }, select: { quantity: true, inStash: true } }),
      ],
      'or creates them': async (db) => {
        const save = (skillType: string) => db.playerSkill.upsert({
          where: { playerId_skillType: { playerId: 'ann', skillType } }, create: { playerId: 'ann', skillType, level: 7 }, update: { level: { increment: 1 } }, select: { skillType: true, level: true },
        });
        return [await save('mining'), await save('fishing'), await save('fishing')];
      },
      'or creates them, without a change': async (db) => {
        const save = (playerId: string) => db.turnBank.upsert({ where: { playerId }, create: { playerId, lastRegenAt: day(8) }, update: {} });
        return [await save('ann'), await save('ben'), await save('ben')];
      },
      'or creates them under another key': async (db) => {
        const save = (id: string) => db.playerSkill.upsert({ where: { id }, create: { playerId: 'ben', skillType: id }, update: { level: 99 }, include: { player: { select: { username: true } } } });
        return [await save('ann-mining'), await save('new')];
      },
    });
  });

  describe('deletes rows like Prisma', () => {
    sameAnswers({
      'one by one': async (db) => [await db.item.delete({ where: { id: 'item-2' } }), await db.item.count({ where: { ownerId: 'ann' } })],
      'and returns what belonged to them': async (db) => [
        await db.player.delete({ where: { id: 'ben' }, select: { username: true, skills: { select: { level: true } }, items: { select: { id: true } } } }),
        await db.playerSkill.count({ where: { playerId: 'ben' } }),
      ],
      'many at once': async (db) => [
        await db.item.deleteMany({ where: { owner: { id: 'ann' }, quantity: { gt: 1 } } }),
        await db.item.deleteMany({ where: { ownerId: 'nobody' } }),
        await db.item.findMany({ where: { ownerId: 'ann' }, select: { id: true } }),
      ],
    });
  });

  const wrong = (value: unknown) => value as never;

  /** Without these checks, a mistake could change or delete every row of a table. */
  describe('refuses what Prisma refuses', () => {
    const change = (where: unknown): Work => (db) => db.player.update({ where: wrong(where), data: { gold: 7 } });
    const deletion = (where: unknown): Work => (db) => db.item.deleteMany({ where: wrong(where) });
    const setGold = (gold: unknown): Work => (db) => db.player.update({ where: { id: 'ann' }, data: { gold: wrong(gold) } });
    const newLog = (result: unknown): Work => (db) => db.activityLog.create({ data: { playerId: 'ann', activityType: 'x', turnsSpent: 0, result: wrong(result) } });
    sameAnswers({
      'an empty condition instead of a key': change({ id: {} }),
      'a condition instead of a key': change({ id: { not: 'nobody' } }),
      'a key that is null': change({ id: null }),
      'one of two keys that is null': (db) => db.account.update({ where: { id: wrong(null), email: 'direct-1@example.test' }, data: { role: 'x' } }),
      'no key': change({ gold: 300 }),
      'half a key': (db) => db.playerSkill.delete({ where: { playerId_skillType: wrong({ playerId: 'ann' }) } }),
      'a condition in a key of several columns': (db) => db.playerSkill.delete({ where: { playerId_skillType: { playerId: 'ann', skillType: wrong({ not: 'x' }) } } }),
      'a condition instead of a key for a deletion': (db) => db.item.delete({ where: { id: wrong({ startsWith: 'item-' }) } }),
      'a condition instead of a key for a new row': (db) => db.turnBank.upsert({ where: { playerId: wrong({}) }, create: { playerId: 'ben' }, update: { currentTurns: 1 } }),
      'a condition instead of a key for a cursor': (db) => db.player.findMany({ cursor: { id: wrong({}) } }),
      'null instead of conditions': deletion(null),
      'a list instead of conditions': deletion([]),
      'a number instead of conditions': deletion(5),
      'null in AND': deletion({ AND: null }),
      'nothing in a list of conditions': deletion({ AND: [undefined] }),
      'a value that is never missing, compared with null': deletion({ NOT: { id: null } }),
      'a value that is never missing, compared with a missing number': deletion({ quantity: { not: NaN } }),
      'null in a list of values': deletion({ currentDurability: { notIn: [5, null] } }),
      'a partner that is never missing, compared with null': deletion({ NOT: { owner: null } }),
      'null for a value that must not be missing': setGold(null),
      'no change at all': setGold({}),
      'two changes at once': setGold({ set: 1, increment: 1 }),
      'a calculation with null': (db) => db.item.update({ where: { id: 'item-1' }, data: { currentDurability: { increment: wrong(null) } } }),
      'a new row without a value that it needs': (db) => db.account.create({ data: wrong({ email: 'direct-3@example.test' }) }),
      'a time without a time zone': (db) => db.player.update({ where: { id: 'ann' }, data: { lastActiveAt: '2026-01-05T10:00:00' } }),
      'a function in JSON': newLog({ a: () => 1 }),
      'nothing in a JSON list': newLog([undefined]),
      'an invalid date in JSON': newLog({ a: new Date(NaN) }),
      'select and include together': (db) => db.player.findUnique(wrong({ where: { id: 'ann' }, select: { id: true }, include: { items: true } })),
    });
  });

  describe('fails like Prisma', () => {
    sameAnswers({
      'if a row must exist': (db) => db.player.findUniqueOrThrow({ where: { id: 'nobody' } }),
      'if a first row must exist': (db) => db.player.findFirstOrThrow({ where: { id: 'nobody' } }),
      'if there is nothing to change': (db) => db.player.update({ where: { id: 'nobody' }, data: { gold: 1 } }),
      'if a condition is not met': (db) => db.player.update({ where: { id: 'ann', gold: { gt: 300 } }, data: { gold: 1 } }),
      'if there is nothing to delete': (db) => db.player.delete({ where: { id: 'nobody' } }),
      'if there is nothing to delete with its partners': (db) => db.player.delete({ where: { id: 'nobody' }, include: { items: true } }),
      'if a value exists already': (db) => db.account.create({ data: { email: 'direct-1@example.test', passwordHash: '' } }),
      'if several values together exist already': (db) => db.playerSkill.create({ data: { playerId: 'ann', skillType: 'mining' } }),
      'if one of many exists already': (db) => db.playerSkill.createMany({ data: [{ playerId: 'ann', skillType: 'x' }, { playerId: 'ann', skillType: 'mining' }] }),
      'if a new partner exists already': (db) => db.guild.create({ data: { name: 'Other', tag: 'OTHR', leaderId: 'ben', members: { create: { playerId: 'ann' } } } }),
      'if a partner is missing': (db) => db.item.create({ data: { templateId: 'nothing', ownerId: 'ann' } }),
      'if a partner is still needed': (db) => db.itemTemplate.delete({ where: { id: 'sword' } }),
      'if a text is too long': (db) => db.player.update({ where: { id: 'ann' }, data: { username: 'x'.repeat(33) } }),
      'if a number is too large': (db) => db.player.update({ where: { id: 'ann' }, data: { gold: { increment: 2_147_483_647 } } }),
      'if the key is missing': (db) => db.player.findUnique({ where: { id: undefined as unknown as string } }),
      'if raw SQL is wrong': (db) => db.$queryRaw`SELECT 1 / 0`,
      'if raw SQL saves a value that exists already': async (db) => {
        const error = await db.$executeRaw`INSERT INTO player_skills (id, player_id, skill_type) VALUES ('x', 'ann', 'mining')`.catch((reason) => reason);
        return [error.code, error.meta.code];
      },
      'if a rule of the table is broken': (db) => db.item.update({ where: { id: 'item-1' }, data: { rarity: 'nonsense' } }),
      'after a caught error': async (db) => {
        await db.$queryRaw`SELECT 1 / 0`.catch(() => undefined);
        return db.player.count();
      },
    });
  });

  it('keeps the values of a row out of its errors', async () => {
    const work = direct.$transaction(async (db) => {
      await createWorld(db);
      await db.item.update({ where: { id: 'item-1' }, data: { rarity: 'nonsense' } });
    });
    const { message } = await work.catch((error: Error) => error) as Error;
    expect(message).toContain('items_rarity_check');
    expect(message).not.toContain('item-1');
  });

  it('finds its tables and enums whatever the search path is', async () => {
    const count = await ask(direct, async (db) => {
      await db.combatTemplate.create({ data: { id: 'plan', playerId: 'ann', name: 'Plan' } });
      await db.$executeRaw`SET LOCAL search_path = pg_catalog`;
      await db.combatTemplateSlot.createMany({ data: [{ templateId: 'plan', sortOrder: 1, actionId: 'a', conditionType: 'resource_below' }] });
      return db.combatTemplateSlot.count({ where: { templateId: 'plan', conditionType: 'resource_below' } });
    });
    expect(count).toBe(1);
  });

  describe('runs raw SQL like Prisma', () => {
    sameAnswers({
      'with every type in the answer': (db) => db.$queryRaw`
        SELECT 1 AS "int", 2::smallint AS "small", 3::bigint AS "big", 1.5::float8 AS "double", 0.1::float4 AS "real", 12.340::numeric AS "numeric",
          TRUE AS "yes", 'text' AS "text", 'v'::varchar(5) AS "varchar", '{"a": [1, null]}'::jsonb AS "jsonb", '[1.5]'::json AS "json", NULL AS "nothing",
          '2026-01-02 03:04:05.678'::timestamp AS "timestamp", '2026-01-02 03:04:05.678+02'::timestamptz AS "timestamptz", '2026-01-02'::date AS "date",
          ARRAY['a', 'b,"c"', NULL] AS "texts", ARRAY[1, 2] AS "ints", COUNT(*) AS "count", SUM(gold) AS "sum", AVG(gold) AS "average"
        FROM players WHERE id IN ('ann', 'ben')`,
      'with values': (db) => {
        const ids = ['ann', 'cleo'];
        return db.$queryRaw`
          SELECT id, gold + ${5} AS gold FROM players
          WHERE id IN (${Prisma.join(ids)}) AND gold > ${100} AND created_at < ${day(30)} AND is_bot = ${false} ${Prisma.sql`AND username = ${'Ann'}`} ${Prisma.empty}
          ORDER BY ${Prisma.raw('gold')} LIMIT ${10}`;
      },
      'with lists and missing values': (db) => db.$queryRaw`SELECT id FROM players WHERE id = ANY(${['ann', 'ben']}) AND ${null}::text IS NULL ORDER BY id`,
      'with lists in the answer': (db) => db.$queryRaw`
        SELECT ARRAY[1, NULL] AS "ints", ARRAY[1, NULL]::bigint[] AS "bigs", ARRAY[1]::smallint[] AS "smalls", ARRAY[1.5]::float8[] AS "doubles", ARRAY[1.5]::numeric[] AS "numerics",
          ARRAY[TRUE, FALSE] AS "booleans", ARRAY['2026-01-02 03:04:05']::timestamp[] AS "timestamps", ARRAY['{"a": 1}']::jsonb[] AS "jsonbs"`,
      'with numbers at the edges': (db) => db.$queryRaw`
        SELECT ${2 ** 53} AS "large", ${1e20} AS "larger", ${0.1 + 0.2} AS "rounded", ${NaN} AS "missing",
          0.30000000000000004::float8 AS "exact", 'NaN'::float8 AS "nan", '-Infinity'::float8 AS "infinity", 5::oid AS "oid"`,
      'that locks rows': (db) => db.$queryRaw`SELECT id FROM players WHERE id = ${'ann'} FOR UPDATE`,
      'that changes rows': (db) => Promise.all([
        db.$executeRaw`UPDATE players SET gold = gold + ${1} WHERE id IN ('ann', 'ben')`,
        db.$executeRaw`DELETE FROM items WHERE owner_id = ${'ann'}`,
        db.$queryRaw`UPDATE players SET gold = 0 WHERE id = 'cleo' RETURNING gold`,
      ]),
    });
  });
});
