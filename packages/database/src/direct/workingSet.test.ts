import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Database, isLocal, rolledBack, show, showError, url } from './__test__/database';
import { createDirectClient, type DatabaseClient, type MemoryPlan } from './client';
import { Connection } from './connection';

/**
 * A work in memory has to give the same answers and leave the same rows as the same calls in a transaction. These tests need
 * a migrated database on this machine in DATABASE_URL. All their rows have ids that begin with `memory-test` and are deleted
 * afterwards.
 */
const id = (name: string) => `memory-test-${name}`;
const [ann, ben] = [id('ann'), id('ben')];
const [sword, ore, herb] = [id('sword'), id('ore'), id('herb')];
const guild = id('guild');
const day = (number: number) => new Date(Date.UTC(2026, 0, number, 12, 30, 15, number * 50));

/** Everything about Ann, as an action of the game would load it. */
const plan: MemoryPlan = {
  owner: ['player', ann],
  own: {
    player: { id: ann },
    turnBank: { playerId: ann },
    playerSkill: { playerId: ann },
    playerEquipment: { playerId: ann },
    item: { ownerId: ann },
    combatTemplate: { playerId: ann },
    combatTemplateSlot: { template: { playerId: ann } },
    combatTemplateSlotAim: { slot: { template: { playerId: ann } } },
    combatTemplateReaction: { template: { playerId: ann } },
    playerQuest: { playerId: ann, status: 'active' },
    guildMember: { playerId: ann },
  },
  shared: { guild: { members: { some: { playerId: ann } } } },
  closed: {
    playerEquipment: 'item', combatTemplateSlot: 'template', combatTemplateSlotAim: 'slot', combatTemplateReaction: 'template',
  },
  guarded: { item: { ownerId: ann, inStash: false, equipment: { none: {} } } },
  copies: { version: async () => 1, tables: ['itemTemplate'] },
};

async function deleteWorld(db: Database): Promise<void> {
  const own = { id: { startsWith: 'memory-test' } };
  await db.guild.deleteMany({ where: own });
  await db.player.deleteMany({ where: own });
  await db.account.deleteMany({ where: own });
  await db.itemTemplate.deleteMany({ where: own });
}

async function createWorld(db: Database): Promise<void> {
  await db.account.createMany({ data: [ann, ben].map((account) => ({ id: account, email: `${account}@example.test`, passwordHash: 'hash' })) });
  await db.player.createMany({
    data: [
      { id: ann, username: ann, accountId: ann, gold: 300, characterXp: 9_007_199_254_740_993n, attributes: { luck: 3, evasion: 1 }, createdAt: day(1) },
      { id: ben, username: ben, accountId: ben, gold: 100, createdAt: day(2) },
    ],
  });
  await db.turnBank.createMany({ data: [ann, ben].map((playerId) => ({ playerId, currentTurns: 1000, lastRegenAt: day(3) })) });
  await db.playerSkill.createMany({
    data: [
      { id: id('ann-mining'), playerId: ann, skillType: 'mining', level: 5, xp: 1234n },
      { id: id('ann-melee'), playerId: ann, skillType: 'melee', level: 2, xp: 20n },
      { id: id('ben-mining'), playerId: ben, skillType: 'mining', level: 9 },
    ],
  });
  await db.itemTemplate.createMany({
    data: [
      { id: sword, name: 'Sword', itemType: 'weapon', slot: 'main_hand', tier: 2, baseStats: { attack: 12.5, accuracy: 3 }, sellPrice: 40 },
      { id: ore, name: 'Ore', itemType: 'material', stackable: true, sellPrice: 1 },
      { id: herb, name: 'Herb', itemType: 'material', stackable: true, tier: 3 },
    ],
  });
  await db.item.createMany({
    data: [
      { id: id('item-1'), templateId: sword, ownerId: ann, rarity: 'rare', currentDurability: 87.25, maxDurability: 100, createdAt: day(5) },
      { id: id('item-2'), templateId: ore, ownerId: ann, quantity: 7, inStash: true, createdAt: day(6) },
      { id: id('item-3'), templateId: ore, ownerId: ann, quantity: 3, createdAt: day(7) },
      { id: id('item-4'), templateId: sword, ownerId: ann, bonusStats: { luck: 0.05, crit: 1 }, currentDurability: 0.1, createdAt: day(8) },
      { id: id('item-5'), templateId: ore, ownerId: ben, quantity: 50, createdAt: day(9) },
    ],
  });
  await db.itemAugment.create({ data: { itemId: id('item-4'), augmentType: 'glow', sourceKey: 'memory-test' } });
  await db.playerEquipment.createMany({ data: [{ playerId: ann, slot: 'main_hand', itemId: id('item-1') }, { playerId: ann, slot: 'head' }] });
  for (const [name, isActive] of [['first', true], ['second', false]] as const) {
    await db.combatTemplate.create({ data: { id: id(name), playerId: ann, name, isActive } });
    await db.combatTemplateSlot.createMany({
      data: [1, 0].map((sortOrder) => ({ id: id(`${name}-${sortOrder}`), templateId: id(name), sortOrder, actionId: 'slash', resource: sortOrder ? 'mana' : null })),
    });
  }
  await db.combatTemplateSlotAim.create({ data: { slotId: id('first-1'), aim: 'strongest' } });
  await db.combatTemplateReaction.create({
    data: { id: id('reaction'), templateId: id('first'), sortOrder: 0, conditionType: 'physical_announced', threshold: 20, actionId: 'parry' },
  });
  await db.playerQuest.createMany({
    data: ['active', 'active', 'claimed'].map((status, i) => ({
      id: id(`quest-${i}`), playerId: ann, questKey: `quest-${i}`, cadence: 'daily', targetValue: 10, rewardAmount: 5, status,
      filterValue: i ? 'mining' : null, assignedAt: day(i + 1), expiresAt: day(i + 10),
    })),
  });
  await db.guild.create({
    data: {
      id: guild, name: 'Memory Test', tag: 'MEMT', leaderId: ann, treasuryTurns: 10,
      members: { create: [{ playerId: ann, role: 'leader', joinedAt: day(1) }, { playerId: ben, joinedAt: day(2) }] },
    },
  });
}

/** All rows that the tests can change. */
async function everything(db: Database): Promise<unknown> {
  const both = { in: [ann, ben] };
  const rows = await Promise.all([
    db.player.findMany({ where: { id: both } }),
    db.turnBank.findMany({ where: { playerId: both } }),
    db.playerSkill.findMany({ where: { playerId: both } }),
    db.playerEquipment.findMany({ where: { playerId: both } }),
    db.item.findMany({ where: { ownerId: both }, include: { itemAugments: true } }),
    db.combatTemplate.findMany({ where: { playerId: both }, include: { slots: { orderBy: { id: 'asc' } } } }),
    db.playerQuest.findMany({ where: { playerId: both } }),
    db.activityLog.findMany({ where: { playerId: both } }),
    db.guildMember.findMany({ where: { guildId: guild } }),
    db.guild.findMany({ where: { id: guild } }),
  ]);
  return rows.map((table: object[]) => show(unordered(table)));
}

/** Without an order, the database gives rows in any order. */
function unordered<T>(rows: T[]): T[] {
  const text = (row: T) => JSON.stringify(show(row));
  return [...rows].sort((left, right) => (text(left) < text(right) ? -1 : 1));
}

const answerOf = (work: () => Promise<unknown>): Promise<unknown> => work().then(show, showError);

describe.skipIf(!isLocal)('a work in memory', () => {
  const direct = createDirectClient(url, new PrismaClient()) as Required<DatabaseClient>;
  /** Everybody else. Calls to this client never belong to the work. */
  const others = createDirectClient(url, new PrismaClient());

  beforeEach(() => direct.$transaction(async (db) => {
    await deleteWorld(db);
    await createWorld(db);
  }));
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await deleteWorld(others);
    await Promise.all([direct.$disconnect(), others.$disconnect()]);
  });

  /** The connections that can't go on before this transaction is over. */
  const waitingFor = (db: Database) => db.$queryRaw<unknown[]>`SELECT pid FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`;

  /** Counts the statements that reach the database while the work is going on. */
  async function inMemory<T>(work: (statements: () => number) => Promise<T>): Promise<T> {
    return direct.$inMemory(plan, async () => {
      const query = vi.spyOn(Connection.prototype, 'query');
      return work(() => query.mock.calls.length);
    });
  }

  type Call = [name: string, call: (db: Database) => Promise<unknown>];

  /** Makes the calls once in a transaction that is rolled back, and once in memory. */
  async function compare(calls: readonly Call[]): Promise<number> {
    const answers = async (db: Database) => {
      const found: unknown[] = [];
      for (const [name, call] of calls) found.push([name, await answerOf(() => call(db))]);
      return found;
    };
    const expected = await rolledBack(direct, async (db) => [await answers(db), await everything(db)]);
    const [found, statements] = await inMemory(async (count) => [await answers(direct), count()] as const);
    expect([found, await everything(direct)]).toEqual(expected);
    return statements;
  }

  describe('knows by itself', () => {
    const [item1, item2, item3] = [1, 2, 3].map((number) => ({ id: id(`item-${number}`) }));

    it.each<Call>([
      ['a row by its key', (db) => db.player.findUnique({ where: { id: ann } })],
      ['a row by several columns', (db) => db.playerEquipment.findUnique({ where: { playerId_slot: { playerId: ann, slot: 'head' } } })],
      ['that a row is missing', (db) => db.playerEquipment.findUnique({ where: { playerId_slot: { playerId: ann, slot: 'legs' } } })],
      ['that a needed row is missing', (db) => db.playerSkill.findUniqueOrThrow({ where: { playerId_skillType: { playerId: ann, skillType: 'magic' } } })],
      ['some of the columns', (db) => db.item.findMany({ where: { ownerId: ann }, select: { quantity: true, id: true }, orderBy: { createdAt: 'asc' } })],
      ['the partners of several rows', (db) => db.item.findMany({
        where: { ownerId: ann },
        orderBy: { createdAt: 'desc' },
        include: { template: true, equipment: { select: { slot: true } } },
      })],
      ['partners of partners', (db) => db.playerEquipment.findMany({
        where: { playerId: ann, itemId: { not: null } },
        select: { slot: true, item: { include: { template: { select: { baseStats: true } } } } },
      })],
      ['a list in its order', (db) => db.combatTemplate.findFirst({ where: { playerId: ann, isActive: true }, include: { slots: { orderBy: { sortOrder: 'asc' } } } })],
      ['a list whose rows can have a partner', (db) => db.combatTemplate.findFirst({
        where: { playerId: ann, isActive: true },
        include: { slots: { orderBy: { sortOrder: 'asc' }, include: { aim: true } }, reactions: { orderBy: { sortOrder: 'asc' } } },
      })],
      ['rows with a certain partner', async (db) => unordered(await db.item.findMany({ where: { ownerId: ann, template: { stackable: true, tier: { lt: 3 } } } }))],
      ['rows without a partner', async (db) => unordered(await db.item.findMany({ where: { ownerId: ann, equipment: { none: {} } } }))],
      ['a part of the rows', (db) => db.item.findMany({ where: { ownerId: ann }, orderBy: [{ inStash: 'desc' }, { createdAt: 'asc' }], skip: 1, take: 2 })],
      ['an order with missing values', (db) => db.item.findMany({ where: { ownerId: ann }, orderBy: [{ currentDurability: 'desc' }, { createdAt: 'asc' }] })],
      ['an order that never gets to the texts', (db) => db.item.findMany({ where: { ownerId: ann }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] })],
      ['a number of rows', (db) => db.playerQuest.count({ where: { playerId: ann, status: 'active', expiresAt: { gt: day(10) } } })],
      ['sums', async (db) => unordered(await db.item.groupBy({ by: ['templateId'], where: { ownerId: ann }, _sum: { quantity: true }, _count: { _all: true } }))],
      ['a table that hardly ever changes', async (db) => unordered(await db.itemTemplate.findMany({ where: { id: { in: [ore, herb, 'nothing'] } } }))],
      ['the guild of the player', (db) => db.guildMember.findUnique({ where: { playerId: ann }, include: { guild: { select: { treasuryTurns: true } } } })],
      ['a new row', (db) => db.item.create({ data: { templateId: ore, ownerId: ann, bonusStats: { longer: 1, b: { y: [1.5, null], x: 'ü' } } } })],
      ['new rows', (db) => db.item.createMany({ data: [{ templateId: ore, ownerId: ann }, { templateId: herb, ownerId: ann, quantity: 2, inStash: true }] })],
      ['new rows of which some exist', (db) => db.playerSkill.createManyAndReturn({
        data: ['mining', 'magic', 'magic'].map((skillType) => ({ playerId: ann, skillType })),
        skipDuplicates: true,
        select: { skillType: true, level: true },
      })],
      ['a new row of an unknown table', (db) => db.activityLog.create({ data: { playerId: ann, activityType: 'x', turnsSpent: 1, result: { longer: 1, a: [] } } })],
      ['a change', (db) => db.player.update({ where: { id: ann }, data: { gold: { decrement: 50 }, characterXp: { increment: 7n }, lastActiveAt: day(4), currentZoneId: null } })],
      ['a change of a missing row', (db) => db.turnBank.update({ where: { playerId: ann, currentTurns: { gt: 5000 } }, data: { currentTurns: 1 } })],
      ['a change under a condition', (db) => db.turnBank.updateMany({ where: { playerId: ann, currentTurns: { gte: 5000 } }, data: { currentTurns: 1 } })],
      ['a change of nothing', (db) => db.item.update({ where: item1, data: {} })],
      ['a row that is new or changes', async (db) => {
        const add = (skillType: string) => db.playerSkill.upsert({
          where: { playerId_skillType: { playerId: ann, skillType } },
          create: { playerId: ann, skillType, xp: 5n },
          update: { xp: { increment: 5n } },
          select: { xp: true, level: true },
        });
        return [await add('mining'), await add('ranged'), await add('ranged')];
      }],
      ['an update time', (db) => db.combatTemplate.update({ where: { id: id('first') }, data: { name: 'renamed' } })],
      ['a deletion', (db) => db.item.delete({ where: item2, include: { template: { select: { name: true } } } })],
      ['a deletion of a missing row', (db) => db.playerSkill.delete({ where: { playerId_skillType: { playerId: ann, skillType: 'magic' } } })],
      ['deletions', (db) => db.item.deleteMany({ where: { ownerId: ann, template: { stackable: true } } })],
      ['several changes of the same rows', async (db) => {
        await db.item.updateMany({ where: { ownerId: ann, id: { in: [item2.id, item3.id] } }, data: { quantity: { increment: 1 }, inStash: false } });
        await db.item.update({ where: item3, data: { quantity: { decrement: 2 }, currentDurability: 0.1 + 0.2 } });
        await db.item.delete({ where: item2 });
        await db.item.create({ data: { ...item2, templateId: herb, ownerId: ann, bonusStats: Prisma.DbNull } });
        return db.item.findMany({ where: { ownerId: ann }, orderBy: { createdAt: 'asc' }, include: { template: true } });
      }],
      ['a list of calls', (db) => {
        const calls = [db.item.update({ where: item3, data: { quantity: 9 } }), db.item.count({ where: { ownerId: ann, quantity: 9 } })];
        return '$transaction' in db ? (db as DatabaseClient).$transaction(calls) : Promise.all(calls);
      }],
    ])('%s', async (...call) => {
      expect(await compare([call])).toBe(0);
    });

    it('that a key is taken', async () => {
      const add = () => answerOf(() => direct.playerSkill.create({ data: { playerId: ann, skillType: 'mining' } }));
      const expected = await add();
      expect(await inMemory(async (statements) => [await add(), statements()])).toEqual([expected, 0]);
      expect(expected).toMatchObject({ code: 'P2002' });
    });
  });

  describe('lets the database answer', () => {
    it.each<Call>([
      ['a question about somebody else', async (db) => unordered(await db.item.findMany({ where: { ownerId: ben } }))],
      ['a question about everybody', async (db) => unordered(await db.playerSkill.findMany({ where: { skillType: 'mining', player: { accountId: { in: [ann, ben] } } } }))],
      ['rows that were not loaded', (db) => db.playerQuest.findMany({ where: { playerId: ann }, orderBy: { assignedAt: 'asc' } })],
      ['one condition or another', async (db) => unordered(await db.item.findMany({ where: { ownerId: ann, NOT: { OR: [{ inStash: true }, { rarity: 'rare' }] } } }))],
      ['a search in texts', (db) => db.itemTemplate.findMany({ where: { id: { startsWith: 'memory-test' }, name: { contains: 'or', mode: 'insensitive' } }, orderBy: { name: 'asc' } })],
      ['an order by text', (db) => db.playerSkill.findMany({ where: { playerId: ann }, orderBy: { skillType: 'asc' } })],
      ['an order that gets to the texts', (db) => db.item.findMany({ where: { ownerId: ann }, orderBy: [{ inStash: 'asc' }, { id: 'desc' }] })],
      ['raw SQL', (db) => db.$queryRaw`SELECT SUM(quantity) AS quantity FROM "items" WHERE owner_id = ${ann}`],
      ['raw SQL in capitals', (db) => db.$queryRaw`SELECT SUM(QUANTITY) AS QUANTITY FROM ITEMS WHERE OWNER_ID = ${ann}`],
      ['a new row with partners', (db) => db.combatTemplate.create({ data: { playerId: ann, name: 'third', slots: { create: [{ sortOrder: 0, actionId: 'stab' }] } }, include: { slots: true } })],
      ['a deletion with consequences', async (db) => [
        await db.item.deleteMany({ where: { id: id('item-1') } }),
        unordered(await db.playerEquipment.findMany({ where: { playerId: ann } })),
        await db.combatTemplate.deleteMany({ where: { playerId: ann, isActive: true } }),
        unordered(await db.combatTemplateSlot.findMany({ where: { template: { playerId: ann } } })),
      ]],
      ['a question about rows that a deletion takes with it', async (db) => {
        const countAugments = () => db.itemAugment.count({ where: { itemId: id('item-4') } });
        return [await countAugments(), await db.item.deleteMany({ where: { id: id('item-4') } }), await countAugments()];
      }],
      ['a new value for a guild', (db) => db.guild.update({ where: { id: guild }, data: { description: 'new' } })],
      ['a change of rows that were loaded because of their partners', (db) => db.combatTemplateSlot.updateMany({ where: { templateId: id('first') }, data: { resource: 'stamina' } })],
    ])('%s', async (...call) => {
      const change: Call = ['change', (db) => db.item.updateMany({ where: { ownerId: ann, templateId: ore }, data: { quantity: { increment: 5 } } })];
      expect(await compare([change, call, change])).toBeGreaterThan(0);
    });
  });

  /** The same numbers for every run. */
  function random(seed: number): (most: number) => number {
    let state = seed;
    return (most) => {
      state = (state + 0x6d2b79f5) | 0;
      let bits = Math.imul(state ^ (state >>> 15), 1 | state);
      bits = (bits + Math.imul(bits ^ (bits >>> 7), 61 | bits)) ^ bits;
      return ((bits ^ (bits >>> 14)) >>> 0) % most;
    };
  }

  /** A list of calls as the game could make them. */
  function randomCalls(seed: number): Call[] {
    const upTo = random(seed);
    const one = <T>(...choices: T[]): T => choices[upTo(choices.length)];
    const itemIds = [1, 2, 3, 4].map((number) => id(`item-${number}`));
    const item = () => one(...itemIds);
    const makers: (() => (db: Database) => Promise<unknown>)[] = [
      () => {
        const data = {
          id: id(`new-${itemIds.length}`), templateId: one(sword, ore, herb), ownerId: ann, quantity: 1 + upTo(9), inStash: one(true, false),
          rarity: one('common', 'rare', 'epic'), currentDurability: one(null, 12.5, 0.1, 100), createdAt: day(10 + itemIds.length),
          bonusStats: one(undefined, { luck: 1, ab: 2, b: 3 }),
        };
        itemIds.push(data.id);
        return (db) => db.item.create({ data, include: { template: { select: { name: true } } } });
      },
      () => {
        const where = { id: item(), quantity: { gte: upTo(6) } };
        const data = one<Prisma.ItemUpdateInput>({ quantity: { increment: upTo(5) } }, { quantity: { decrement: upTo(3) } }, { quantity: upTo(9) });
        return (db) => db.item.updateMany({ where, data });
      },
      () => {
        const where = { id: item() };
        const currentDurability = one<Prisma.ItemUpdateInput['currentDurability']>(null, 99.9, { decrement: 0.3 }, { increment: 1.7 });
        const data = { currentDurability, inStash: one(undefined, true) };
        return (db) => db.item.update({ where, data, select: { id: true, currentDurability: true } });
      },
      () => {
        const where: Prisma.ItemWhereInput = {
          ownerId: ann, rarity: one(undefined, { equals: 'rare' }, { in: ['common', 'epic'] }), inStash: one(undefined, false), quantity: one(undefined, { lte: 5 }, { not: 3 }),
          currentDurability: one(undefined, null, { gt: 1 }), template: one(undefined, { stackable: true }), equipment: one(undefined, { some: { slot: 'main_hand' } }, { none: {} }),
        };
        const [skip, take, quantity] = [one(undefined, 1), one(undefined, 2), one<Prisma.SortOrder>('asc', 'desc')];
        return async (db) => {
          const items = await db.item.findMany({ where, skip, take, orderBy: [{ quantity }, { createdAt: 'asc' }], include: { equipment: true } });
          return items.map(({ equipment, ...rest }) => ({ ...rest, equipment: unordered(equipment) }));
        };
      },
      () => {
        const where: Prisma.ItemWhereInput = { ownerId: ann, rarity: { not: one('common', 'rare') }, currentDurability: one(undefined, { gte: 50 }) };
        return async (db) => [await db.item.count({ where }), unordered(await db.item.groupBy({ by: ['inStash', 'templateId'], where, _sum: { quantity: true }, _count: { _all: true } }))];
      },
      () => {
        const where = { ownerId: ann, id: { in: [item(), item()] }, equipment: { none: {} } };
        return (db) => db.item.deleteMany({ where });
      },
      () => {
        const [slot, itemId] = [one('main_hand', 'head', 'legs'), one(null, item())];
        return async (db) => {
          // Somebody else's rows can only refer to an item that is still there.
          const worn = itemId === null ? null : await db.item.findUnique({ where: { id: itemId }, select: { id: true } });
          return db.playerEquipment.upsert({
            where: { playerId_slot: { playerId: ann, slot } },
            create: { playerId: ann, slot, itemId: worn?.id },
            update: { itemId: worn?.id ?? null },
            include: { item: { select: { quantity: true } } },
          });
        };
      },
      () => {
        const [skillType, xp] = [one('mining', 'melee', 'magic'), BigInt(upTo(100))];
        const update = { xp: { increment: xp }, level: one(undefined, { increment: 1 }), lastXpResetAt: one(undefined, day(20)) };
        return (db) => db.playerSkill.upsert({
          where: { playerId_skillType: { playerId: ann, skillType } },
          create: { playerId: ann, skillType, xp },
          update,
        });
      },
      () => {
        const data: Prisma.PlayerUpdateInput = { gold: { increment: upTo(50) - 25 }, lastActiveAt: one(null, day(11)), attributes: one(undefined, { evasion: 2, luck: 1 }) };
        return (db) => db.player.update({ where: { id: ann }, data, select: { gold: true, attributes: true, lastActiveAt: true } });
      },
      () => {
        const least = upTo(1200);
        return (db) => db.turnBank.updateMany({ where: { playerId: ann, currentTurns: { gte: least } }, data: { currentTurns: { decrement: least }, lastRegenAt: day(12) } });
      },
      () => {
        const step = upTo(6);
        return async (db) => {
          for (const quest of await db.playerQuest.findMany({ where: { playerId: ann, status: 'active' }, orderBy: { assignedAt: 'asc' } })) {
            const isDone = quest.currentValue + step >= quest.targetValue;
            await db.playerQuest.update({ where: { id: quest.id }, data: { currentValue: { increment: step }, completedAt: isDone ? day(13) : undefined } });
          }
        };
      },
      () => {
        const turns = upTo(20);
        return async (db) => [
          await db.guild.update({ where: { id: guild }, data: { treasuryTurns: { increment: turns } }, select: { treasuryTurns: true } }),
          await db.guildMember.updateMany({ where: { playerId: ann }, data: { totalTurnsContributed: { increment: turns }, lastActiveAt: day(14) } }),
        ];
      },
      () => async (db) => {
        const skills = await db.playerSkill.findMany({ where: { player: { gold: { gt: 280 } }, playerId: ann, xp: { gt: 21n } }, orderBy: { xp: 'desc' }, include: { player: { select: { gold: true } } } });
        // Two with the same XP can come in any order.
        return [skills.map(({ xp }) => xp), unordered(skills)];
      },
      // Now and then the database has to answer.
      () => (upTo(3) > 0 ? (db) => db.item.count({ where: { ownerId: ann } }) : async (db) => unordered(await db.item.findMany({ where: { owner: { accountId: ann } } }))),
    ];
    return Array.from({ length: 12 }, (_, i): Call => {
      const maker = upTo(makers.length);
      return [`call ${i} of kind ${maker}`, makers[maker]()];
    });
  }

  it.each(Array.from({ length: Number(process.env.RUNS ?? 80) }, (_, i) => i + 1))('is the same as a transaction, whatever happens: %i', async (seed) => {
    await compare(randomCalls(seed));
  });

  describe('when somebody else changes something at the same time', () => {
    const [item2, item3, first, quest] = ['item-2', 'item-3', 'first', 'quest-0'].map((name) => ({ id: id(name) }));
    const spend = (db: Database) => db.turnBank.updateMany({ where: { playerId: ann, currentTurns: { gte: 100 } }, data: { currentTurns: { decrement: 100 } } });
    const learn = (db: Database) => db.playerSkill.create({ data: { playerId: ann, skillType: 'magic' } });
    const find = (db: Database) => db.item.create({ data: { templateId: herb, ownerId: ann } });
    const setQuantity = (db: Database, where = item3) => db.item.update({ where, data: { quantity: 4 } });
    const keepQuantity = (db: Database) => db.item.update({ where: item2, data: { quantity: 7 } });
    const setLastActive = (db: Database, lastActiveAt: Date) => db.player.update({ where: { id: ann }, data: { lastActiveAt } });

    it.each<[string, mine: (db: Database) => Promise<unknown>, theirs: (db: Database) => Promise<unknown>]>([
      ['the same value', spend, spend],
      [
        'a value that a condition has looked at',
        (db) => db.item.updateMany({ where: { ownerId: ann, inStash: false, templateId: ore }, data: { quantity: 1 } }),
        (db) => db.item.update({ where: item3, data: { inStash: true } }),
      ],
      [
        'a value that a condition has looked at, even if nothing else is different',
        (db) => db.item.updateMany({ where: { id: item3.id, rarity: 'common' }, data: { quantity: 3 } }),
        (db) => db.item.update({ where: item3, data: { rarity: 'epic' } }),
      ],
      [
        'an update time that a condition has looked at',
        (db) => db.combatTemplate.updateMany({ where: { id: first.id, updatedAt: { gt: day(1) } }, data: { name: 'mine' } }),
        (db) => db.combatTemplate.update({ where: first, data: { isActive: false } }),
      ],
      [
        'a value for which the row was loaded',
        (db) => db.playerQuest.update({ where: quest, data: { currentValue: { increment: 1 } } }),
        (db) => db.playerQuest.update({ where: quest, data: { status: 'expired' } }),
      ],
      ['the contents of the backpack', find, find],
      ['the contents of the backpack, even if it holds as many items as before', find, async (db) => {
        await db.item.delete({ where: item3 });
        await find(db);
      }],
      ['a row that is deleted', (db) => db.item.delete({ where: item2 }), (db) => setQuantity(db, item2)],
      ['a row that somebody else deletes', (db) => setQuantity(db, item2), (db) => db.item.delete({ where: item2 })],
      ['a row that somebody else deletes, even if its values stay the same', keepQuantity, (db) => db.item.delete({ where: item2 })],
      ['a value that one of them keeps', keepQuantity, (db) => setQuantity(db, item2)],
      ['a missing value', (db) => setLastActive(db, day(20)), (db) => setLastActive(db, day(21))],
      ['one of several rows', (db) => db.item.updateMany({ where: { ownerId: ann }, data: { quantity: { increment: 1 } } }), (db) => setQuantity(db, item2)],
      ['a key that is free', learn, learn],
    ])('fails and changes nothing if both change %s', async (_name, mine, theirs) => {
      let expected: unknown;
      const work = inMemory(async () => {
        await mine(direct);
        await direct.player.update({ where: { id: ann }, data: { gold: 0 } });
        await theirs(others);
        expected = await everything(others);
      });
      await expect(work).rejects.toMatchObject({ code: 'P2034' });
      expect(await everything(others)).toEqual(expected);
    });

    it('says whose rows have changed', async () => {
      const work = inMemory(async () => {
        await setQuantity(direct);
        await spend(direct);
        await spend(others);
      });
      await expect(work).rejects.toMatchObject({ code: 'P2034', meta: { modelName: 'TurnBank' } });
    });

    it.each<[string, mine: (db: Database) => Promise<unknown>, error: object]>([
      ['a key that somebody had before', (db) => db.playerSkill.create({ data: { playerId: ben, skillType: 'mining' } }), { code: 'P2002' }],
      ['a division by zero', (db) => db.item.update({ where: item3, data: { quantity: { divide: 0 } } }), { message: expect.stringContaining('division by zero') }],
    ])('doesn\'t blame others for %s', async (_name, mine, error) => {
      await expect(inMemory(() => mine(direct))).rejects.toMatchObject(error);
    });

    it('doesn\'t mind a change of what it leaves to the database', async () => {
      await inMemory(async () => {
        await setQuantity(direct);
        await others.item.update({ where: item3, data: { maxDurability: 10 } });
        await direct.item.update({ where: item3, data: { maxDurability: { multiply: 2 } } });
      });
      expect(await others.item.findUnique({ where: item3 })).toMatchObject({ quantity: 4, maxDurability: 20 });
    });

    it('doesn\'t mind changes of something else', async () => {
      await inMemory(async () => {
        await spend(direct);
        await setQuantity(direct);
        await direct.combatTemplate.update({ where: first, data: { name: 'mine' } });
        await others.item.update({ where: item3, data: { rarity: 'epic' } });
        await setQuantity(others, item2);
        await others.combatTemplate.update({ where: first, data: { isActive: false } });
      });
      expect(await direct.item.findMany({ where: { ownerId: ann, templateId: ore }, orderBy: { createdAt: 'asc' } })).toMatchObject([
        { ...item2, quantity: 4 },
        { ...item3, quantity: 4, rarity: 'epic' },
      ]);
      expect(await direct.combatTemplate.findUnique({ where: first })).toMatchObject({ name: 'mine', isActive: false });
    });

    type Step = (db: Database) => Promise<unknown>;
    it.each<[string, theirFirst: Step, mine: Step, theirNext: Step]>([
      [
        'the player',
        (db) => db.$queryRaw`SELECT id FROM players WHERE id = ${ann} FOR NO KEY UPDATE`,
        (db) => db.item.delete({ where: item3 }),
        (db) => db.$queryRaw`SELECT id FROM items WHERE id = ${item3.id} FOR UPDATE NOWAIT`,
      ],
      [
        'the guild',
        (db) => db.$queryRaw`SELECT id FROM guilds WHERE id = ${guild} FOR NO KEY UPDATE`,
        async (db) => {
          await db.guildMember.update({ where: { playerId: ann }, data: { totalTurnsContributed: { increment: 5 } } });
          await db.guild.update({ where: { id: guild }, data: { treasuryTurns: { increment: 5 } } });
        },
        (db) => db.$queryRaw`SELECT 1 FROM guild_members WHERE player_id = ${ann} FOR UPDATE NOWAIT`,
      ],
    ])('waits for those who hold %s, and doesn\'t hold yet what they need next', async (_name, theirFirst, mine, theirNext) => {
      let work: Promise<unknown> | undefined;
      await others.$transaction(async (db) => {
        await theirFirst(db);
        work = inMemory(() => mine(direct));
        await vi.waitFor(async () => expect(await waitingFor(db)).toHaveLength(1));
        await theirNext(db);
      });
      await work;
    });

    it('adds to the numbers of a guild without reading them again', async () => {
      const give = (db: Database, treasuryTurns: number) => db.guild.update({ where: { id: guild }, data: { treasuryTurns: { increment: treasuryTurns } } });
      await inMemory(async () => {
        await give(direct, 5);
        await give(others, 100);
        expect(await give(direct, 2)).toMatchObject({ treasuryTurns: 17 });
      });
      expect(await direct.guild.findUnique({ where: { id: guild } })).toMatchObject({ treasuryTurns: 117 });
    });

    it('takes from a guild only what it still has', async () => {
      const take = (db: Database) => db.guild.updateMany({ where: { id: guild, treasuryTurns: { gte: 6 } }, data: { treasuryTurns: { decrement: 6 } } });
      await inMemory(async () => {
        await take(others);
        expect(await take(direct)).toEqual({ count: 0 });
      });
      expect(await direct.guild.findUnique({ where: { id: guild } })).toMatchObject({ treasuryTurns: 4 });
    });

    it('lets several of them go on one after the other', async () => {
      const once = async (): Promise<void> => {
        await inMemory(() => spend(direct)).catch((error: Prisma.PrismaClientKnownRequestError) => (error.code === 'P2034' ? once() : Promise.reject(error)));
      };
      await Promise.all(Array.from({ length: 8 }, once));
      expect(await direct.turnBank.findUnique({ where: { playerId: ann } })).toMatchObject({ currentTurns: 200 });
    });
  });

  describe('happens as a whole or not at all', () => {
    const takeGold = () => direct.player.update({ where: { id: ann }, data: { gold: { decrement: 100 } } });
    const goldOfAnn = async () => (await direct.player.findUniqueOrThrow({ where: { id: ann } })).gold;

    it('shows nobody else what has changed until it is over', async () => {
      await inMemory(async (statements) => {
        await takeGold();
        expect(await goldOfAnn()).toBe(200);
        expect(statements()).toBe(0);
        expect(await others.player.findUnique({ where: { id: ann } })).toMatchObject({ gold: 300 });
      });
      expect(await goldOfAnn()).toBe(200);
    });

    it('changes nothing if it throws', async () => {
      const work = inMemory(async () => {
        await takeGold();
        // This needs the database, so the change is there already.
        await direct.item.count({ where: { owner: { gold: 200 } } });
        throw new Error('changed my mind');
      });
      await expect(work).rejects.toThrow('changed my mind');
      expect(await goldOfAnn()).toBe(300);
    });

    it.each([new Error('not enough'), undefined])('changes nothing if a transaction in it fails with %s, even if nobody cares', async (reason) => {
      const work = inMemory(async () => {
        await direct.$transaction(async (db) => {
          await db.player.update({ where: { id: ann }, data: { gold: 1 } });
          throw reason;
        }).catch(() => undefined);
      });
      await expect(work).rejects.toBe(reason);
      expect(await goldOfAnn()).toBe(300);
    });

    it('changes nothing if it throws, even with raw SQL that looks like a question', async () => {
      const work = inMemory(async () => {
        await direct.$executeRaw`SELECT 1 AS number INTO memory_test_numbers`;
        throw new Error('changed my mind');
      });
      await expect(work).rejects.toThrow('changed my mind');
      expect(await direct.$queryRaw`SELECT to_regclass('memory_test_numbers')::text AS name`).toEqual([{ name: null }]);
    });

    it('changes nothing if the database refuses something, even if nobody cares', async () => {
      const work = inMemory(async () => {
        await takeGold();
        await direct.$executeRaw`UPDATE "items" SET template_id = 'nothing' WHERE owner_id = ${ann}`.catch(() => undefined);
      });
      await expect(work).rejects.toMatchObject({ code: 'P2003' });
      expect(await goldOfAnn()).toBe(300);
    });

    it('changes nothing if a part of a call fails, even if nobody cares', async () => {
      const work = inMemory(async () => {
        await takeGold();
        const slots = { create: [{ sortOrder: 0, actionId: '\uD800' }] };
        await direct.combatTemplate.create({ data: { playerId: ann, name: 'third', slots } }).catch(() => undefined);
      });
      await expect(work).rejects.toThrow('half a character');
      expect(await goldOfAnn()).toBe(300);
    });

    it.each<[string, error: string, ...Prisma.ItemUpdateInput[]]>([
      ['a number gets too big, even if it would get smaller again', 'integer out of range', { quantity: { increment: 2 ** 31 - 1 } }, { quantity: { decrement: 2 ** 31 - 1 } }],
      ['a number changes by too much, even if it would fit', 'out of range for type integer', { quantity: { decrement: 2 ** 31 } }],
      ['a fraction gets too big', 'overflow', { currentDurability: 1e308 }, { currentDurability: { increment: 1e308 } }],
    ])('changes nothing if %s', async (_name, error, ...changes) => {
      const work = inMemory(async () => {
        await takeGold();
        for (const data of changes) await direct.item.update({ where: { id: id('item-3') }, data });
      });
      await expect(work).rejects.toThrow(error);
      expect(await goldOfAnn()).toBe(300);
    });

    it('changes nothing if a new row refers to a missing one', async () => {
      const work = inMemory(async () => {
        await takeGold();
        await direct.item.create({ data: { templateId: 'nothing', ownerId: ann } });
      });
      await expect(work).rejects.toMatchObject({ code: 'P2003' });
      expect(await goldOfAnn()).toBe(300);
    });

    it('contains the works in it', async () => {
      const work = inMemory(async () => {
        await direct.$inMemory({ own: {} }, takeGold);
        expect(await goldOfAnn()).toBe(200);
        throw new Error('changed my mind');
      });
      await expect(work).rejects.toThrow('changed my mind');
      expect(await goldOfAnn()).toBe(300);
    });

    it('doesn\'t contain the works that begin after its end', async () => {
      let late: Promise<unknown> | undefined;
      await inMemory(async () => {
        late = new Promise((resolve) => { setTimeout(resolve, 50); }).then(() => inMemory(async () => {
          await takeGold();
          expect(await others.player.findUnique({ where: { id: ann } })).toMatchObject({ gold: 300 });
        }));
      });
      await late;
      expect(await goldOfAnn()).toBe(200);
    });

    it('doesn\'t contain what is said to happen at once', async () => {
      const work = inMemory(async () => {
        await takeGold();
        await direct.$atOnce(() => direct.$transaction(async (db) => {
          await db.playerSkill.update({ where: { id: id('ann-mining') }, data: { level: 6 } });
        }));
        // The memory has to notice it.
        expect(await direct.playerSkill.findUnique({ where: { id: id('ann-mining') } })).toMatchObject({ level: 6 });
        throw new Error('changed my mind');
      });
      await expect(work).rejects.toThrow('changed my mind');
      expect(await goldOfAnn()).toBe(300);
      expect(await direct.playerSkill.findUnique({ where: { id: id('ann-mining') } })).toMatchObject({ level: 6 });
    });

    it('has no isolation level, except for what happens at once', async () => {
      const takeSafely = () => direct.$transaction(takeGold, { isolationLevel: 'Serializable' });
      await expect(inMemory(takeSafely)).rejects.toThrow('$atOnce');
      await inMemory(() => direct.$atOnce(takeSafely));
      expect(await goldOfAnn()).toBe(200);
    });

    it.each([
      ['a change', takeGold],
      ['a transaction', () => direct.$transaction(takeGold)],
    ])('warns about %s that comes too late', async (_name, take) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      let late: Promise<unknown> | undefined;
      const work = inMemory(async () => {
        late = new Promise((resolve) => { setTimeout(resolve, 50); }).then(take);
        throw new Error('changed my mind');
      });
      await expect(work).rejects.toThrow('changed my mind');
      expect(warn).not.toHaveBeenCalled();
      await late;
      expect(warn).toHaveBeenCalled();
      expect(await goldOfAnn()).toBe(200);
    });
  });

  it('loads everything with one packet and saves everything with another one', async () => {
    const { packets, statements } = await countPackets(() => direct.$inMemory(plan, async () => {
      await direct.player.update({ where: { id: ann }, data: { gold: 1 } });
      await direct.item.updateMany({ where: { ownerId: ann }, data: { quantity: { increment: 1 } } });
      await direct.item.create({ data: { templateId: ore, ownerId: ann } });
    }));
    // The templates come from the copy. Both packets have a BEGIN and a COMMIT. In the second one there is one change for each
    // table, the lock of the owner and the contents of the backpack.
    expect({ packets, statements }).toEqual({ packets: 2, statements: 14 + 7 });
  });

  it('finds all rows as they were at the same moment', async () => {
    const [player, turnBank] = [{ where: { id: ann } }, { where: { playerId: ann } }];
    let work: Promise<unknown[]> | undefined;
    await others.$transaction(async (db) => {
      // The work has to wait for this table. By then it has read the player already.
      await db.$executeRaw`LOCK TABLE turn_banks IN ACCESS EXCLUSIVE MODE`;
      work = direct.$inMemory(plan, () => Promise.all([direct.player.findUnique(player), direct.turnBank.findUnique(turnBank)]));
      await vi.waitFor(async () => expect(await waitingFor(db)).toHaveLength(1));
      await db.player.update({ ...player, data: { gold: 400 } });
      await db.turnBank.update({ ...turnBank, data: { currentTurns: 900 } });
    });
    expect(await work).toMatchObject([{ gold: 300 }, { currentTurns: 1000 }]);
  });

  it('doesn\'t mind if somebody else on the same connection fails to load their rows', async () => {
    const address = new URL(url);
    // One of them is for changes, so all others share the other one.
    address.searchParams.set('connection_limit', '2');
    const crowded = createDirectClient(address.href, new PrismaClient()) as Required<DatabaseClient>;
    const ask = () => crowded.turnBank.findMany({ where: { playerId: ann } });
    const load = (own: MemoryPlan['own'] = {}) => crowded.$inMemory({ own: { ...own, turnBank: { playerId: ann } } }, ask);
    // All three have the same statement about the turn bank. The transaction of the first one fails before it is prepared.
    const [failed, ...found] = await Promise.allSettled([load({ player: { gold: 2 ** 40 } }), load(), ask()]);
    expect(failed).toMatchObject({ reason: { message: expect.stringContaining('out of range') } });
    expect(found).toMatchObject(Array(2).fill({ value: [{ currentTurns: 1000 }] }));
    expect(await Promise.all([ask(), load()])).toMatchObject(Array(2).fill([{ currentTurns: 1000 }]));
    await crowded.$disconnect();
  });

  it('asks everything else that it will need together with the rows', async () => {
    const ask = () => direct.item.count({ where: { owner: { accountId: ann } } });
    const { packets } = await countPackets(() => direct.$inMemory({ ...plan, questions: [ask] }, async () => {
      expect([await ask(), await ask()]).toEqual([4, 4]);
    }));
    expect(packets).toBe(1);
  });

  it('refuses questions that change something, because they would come before all checks', async () => {
    const change = () => direct.$executeRaw`UPDATE "players" SET gold = 1 WHERE id = ${ann}`;
    await expect(direct.$inMemory({ ...plan, questions: [change] }, async () => undefined)).rejects.toThrow('questions of a plan');
    expect(await others.player.findUnique({ where: { id: ann } })).toMatchObject({ gold: 300 });
  });

  it('asks again if something has changed', async () => {
    const ask = () => direct.item.count({ where: { owner: { accountId: ann } } });
    await inMemory(async () => {
      expect(await ask()).toBe(4);
      await direct.item.create({ data: { templateId: ore, ownerId: ann } });
      expect(await ask()).toBe(5);
      await direct.item.create({ data: { templateId: ore, ownerId: ann } });
      expect(await ask()).toBe(6);
    });
  });

  it('always asks raw SQL again', async () => {
    await inMemory(async (statements) => {
      await direct.itemAugment.count();
      const [[text]] = vi.mocked(Connection.prototype.query).mock.calls;
      for (let i = 0; i < 2; i++) await direct.$queryRaw(Prisma.raw(text));
      expect(statements()).toBe(3);
    });
  });

  it('doesn\'t think that it has all rows of a player if it has loaded only some of them', async () => {
    const own = { item: { ownerId: { equals: ann, not: ann } } };
    expect(await direct.$inMemory({ own }, () => direct.item.count({ where: { ownerId: ann } }))).toBe(4);
  });

  it('keeps copies of whole tables until their version changes', async () => {
    const tierOf = (version: number) => direct.$inMemory({ own: {}, copies: { version: async () => version, tables: ['itemTemplate'] } }, async () =>
      (await direct.itemTemplate.findUniqueOrThrow({ where: { id: sword } })).tier);
    expect(await tierOf(11)).toBe(2);
    await direct.itemTemplate.update({ where: { id: sword }, data: { tier: 5 } });
    expect(await tierOf(11)).toBe(2);
    expect(await tierOf(12)).toBe(5);
  });

  /** How many times the client sends something, and how many statements that is. */
  async function countPackets(work: () => Promise<unknown>): Promise<{ packets: number; statements: number }> {
    await direct.$inMemory(plan, () => direct.player.updateMany({ where: { id: ann }, data: { gold: { increment: 1 } } }));
    let packets = 0;
    const query = vi.spyOn(Connection.prototype, 'query');
    const command = vi.spyOn(Connection.prototype, 'command');
    const immediate = vi.spyOn(globalThis, 'setImmediate').mockImplementation(((send: () => void) => {
      packets++;
      return setTimeout(send, 0);
    }) as never);
    await work().finally(() => immediate.mockRestore());
    return { packets, statements: query.mock.calls.length + command.mock.calls.length };
  }
});
