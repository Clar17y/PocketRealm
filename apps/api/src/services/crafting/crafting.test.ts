import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@pocketrealm/database';
import { redis } from '../../redis';
import { broadcastCraftActivity } from '../chatActivityService';
import { craftItem } from './craftRouteService';
import { orderCraft } from './orderRouteService';

vi.mock('../chatActivityService', async (importOriginal) => ({
  ...await importOriginal<typeof import('../chatActivityService')>(),
  broadcastCraftActivity: vi.fn(async () => {}),
}));

/** These tests need a migrated database on this machine in DATABASE_URL, and leave nothing behind. */
const hasDatabase = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '');

/** With these dice every craft is common, and the forge always works up to rare and never to epic. */
const DICE = 0.3;
const TURNS = 1000;
/** A bow takes 10 turns and 2 pieces of wood */
const BOW_TURNS = 10;
/** Four bows, and three forgings that lift them to a rare one */
const RARE_BOW_TURNS = 4 * BOW_TURNS + 2 * 100 + 250;

describe.skipIf(!hasDatabase)('crafting', () => {
  let seasonId: string;
  let zoneId: string;
  let woodId: string;
  let bowId: string;
  let plankId: string;
  let bowRecipeId: string;
  let plankRecipeId: string;
  let accountId: string;
  let playerId: string;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const now = new Date();
    seasonId = (await prisma.season.create({ data: { name: 'Crafting test', status: 'active', startsAt: now, endsAt: now } })).id;
    zoneId = (await prisma.zone.create({
      data: { name: 'Crafting test', seasonId, travelCost: 1, zoneType: 'town', maxCraftingLevel: null },
    })).id;
    const createTemplate = async (name: string, data: { itemType: string; stackable?: boolean; slot?: string; baseStats?: object }) =>
      (await prisma.itemTemplate.create({ data: { name, seasonId, ...data } })).id;
    woodId = await createTemplate('Test Wood', { itemType: 'resource', stackable: true });
    plankId = await createTemplate('Test Plank', { itemType: 'resource', stackable: true });
    bowId = await createTemplate('Test Bow', { itemType: 'weapon', slot: 'main_hand', baseStats: { rangedPower: 10, accuracy: 5 } });
    const recipe = { seasonId, skillType: 'weaponsmithing', requiredLevel: 1, turnCost: BOW_TURNS, materials: [{ templateId: woodId, quantity: 2 }] };
    bowRecipeId = (await prisma.craftingRecipe.create({ data: { ...recipe, resultTemplateId: bowId, xpReward: 5000 } })).id;
    plankRecipeId = (await prisma.craftingRecipe.create({ data: { ...recipe, resultTemplateId: plankId, xpReward: 5 } })).id;
  });

  beforeEach(async () => {
    vi.spyOn(Math, 'random').mockReturnValue(DICE);
    accountId = (await prisma.account.create({ data: { email: `ann.${seasonId}@example.test`, passwordHash: 'hash' } })).id;
    playerId = (await prisma.player.create({ data: { accountId, username: 'Ann', seasonId, currentZoneId: zoneId } })).id;
    await prisma.turnBank.create({ data: { playerId, currentTurns: TURNS, lastRegenAt: new Date() } });
    await prisma.playerSkill.create({ data: { playerId, skillType: 'weaponsmithing' } });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.mocked(broadcastCraftActivity).mockClear();
    await prisma.guild.deleteMany({ where: { seasonId } });
    await prisma.account.deleteMany({ where: { id: accountId } });
  });

  afterAll(async () => {
    await prisma.craftingRecipe.deleteMany({ where: { seasonId } });
    await prisma.itemTemplate.deleteMany({ where: { seasonId } });
    await prisma.zone.deleteMany({ where: { seasonId } });
    await prisma.season.deleteMany({ where: { id: seasonId } });
    vi.useRealTimers();
    await prisma.$disconnect();
    redis.disconnect();
  });

  const player = () => ({ accountId, playerId, username: 'Ann', role: 'player', seasonId });
  const craft = (body: object) => craftItem({ player: player(), body: { recipeId: bowRecipeId, ...body } });
  const order = (body: object = {}) =>
    orderCraft({ player: player(), body: { recipeId: bowRecipeId, rarity: 'rare', maxCrafts: 100, ...body } });

  const give = (templateId: string, quantity: number, inStash = false) =>
    prisma.item.create({ data: { ownerId: playerId, templateId, quantity, inStash } });
  const giveBows = (count: number) =>
    prisma.item.createMany({ data: Array.from({ length: count }, () => ({ ownerId: playerId, templateId: bowId })) });
  const getItems = (templateId: string) => prisma.item.findMany({
    where: { ownerId: playerId, templateId },
    select: { rarity: true, quantity: true, inStash: true },
    orderBy: [{ inStash: 'asc' }, { rarity: 'asc' }],
  });
  const countWood = async () => (await getItems(woodId)).reduce((sum, { quantity }) => sum + quantity, 0);
  const countTurns = async () => (await prisma.turnBank.findUniqueOrThrow({ where: { playerId } })).currentTurns;
  const getStats = () => prisma.playerStats.findUniqueOrThrow({ where: { playerId } });
  const getXpInWindow = async () => (await prisma.playerSkill.findFirstOrThrow({ where: { playerId } })).dailyXpGained;

  describe('one recipe', () => {
    it('takes the turns and the materials, also from the stash, and adds the pieces', async () => {
      await give(woodId, 3);
      await give(woodId, 5, true);

      const { body } = await craft({ quantity: 3 });

      const bow = { rarity: 'common', quantity: 1, inStash: false };
      expect(await getItems(bowId)).toEqual([bow, bow, bow]);
      expect(await countWood()).toBe(2);
      expect(await countTurns()).toBe(TURNS - 3 * BOW_TURNS);
      expect(await getStats()).toMatchObject({ totalCrafts: 3, totalRaresCrafted: 0, totalForgeUpgrades: 0, totalTurnsSpent: 3 * BOW_TURNS });
      expect(body).toMatchObject({ crafted: { resultTemplateId: bowId, quantity: 3 }, turns: { spent: 3 * BOW_TURNS } });
      expect(body).not.toHaveProperty('order');
      await expect(craft({ quantity: 2 })).rejects.toMatchObject({ code: 'INSUFFICIENT_ITEMS' });
    });

    it('puts what stacks on the stack that is there, in the backpack or in the stash', async () => {
      await give(woodId, 12);
      await give(plankId, 7);

      await craft({ recipeId: plankRecipeId, quantity: 2 });
      await craft({ recipeId: plankRecipeId, quantity: 3, destination: 'stash' });
      await craft({ recipeId: plankRecipeId, destination: 'stash' });

      expect(await getItems(plankId)).toEqual([
        { rarity: 'common', quantity: 9, inStash: false },
        { rarity: 'common', quantity: 4, inStash: true },
      ]);
    });

    it('works into the stash with a backpack that is too heavy, and tells the website only about the backpack', async () => {
      await giveBows(40);
      await give(woodId, 102, true);

      await expect(craft({})).rejects.toMatchObject({ code: 'OVER_ENCUMBERED' });
      await expect(craft({ quantity: 51, destination: 'stash' })).rejects.toMatchObject({ code: 'TOO_MANY_PIECES' });
      const { body } = await craft({ quantity: 2, destination: 'stash' });

      expect((await getItems(bowId)).filter(({ inStash }) => inStash)).toHaveLength(2);
      expect(body).toMatchObject({ craftedItemDetails: [{ rarity: 'common' }, { rarity: 'common' }], stateUpdates: { inventoryUsedSlots: 40 } });
      expect(body).not.toHaveProperty('stateUpdates.inventoryAdded');
    });
  });

  describe('an order', () => {
    it('crafts and forges until the piece is done, and leaves older pieces alone', async () => {
      await give(woodId, 100);
      await giveBows(2);

      const { body } = await order();

      expect(await getItems(bowId)).toEqual([
        { rarity: 'common', quantity: 1, inStash: false },
        { rarity: 'common', quantity: 1, inStash: false },
        { rarity: 'rare', quantity: 1, inStash: false },
      ]);
      expect(await countWood()).toBe(100 - 4 * 2);
      expect(await countTurns()).toBe(TURNS - RARE_BOW_TURNS);
      expect(await getStats()).toMatchObject({
        totalCrafts: 4, totalRaresCrafted: 1, totalEpicsCrafted: 0, totalForgeUpgrades: 3, totalTurnsSpent: RARE_BOW_TURNS,
      });
      const summary = {
        rarity: 'rare', pieces: 1, finished: 1, end: 'done',
        crafted: { common: 4 }, forged: { common: 2, uncommon: 1 }, worked: { common: 2, uncommon: 1 },
      };
      expect(body).toMatchObject({ crafted: { quantity: 4 }, order: summary, craftedItemDetails: [{ rarity: 'rare', isCrit: true }] });
      const log = await prisma.activityLog.findFirstOrThrow({ where: { playerId, activityType: 'crafting' } });
      expect(log).toMatchObject({ turnsSpent: RARE_BOW_TURNS, result: { quantity: 4, destination: 'inventory', order: summary } });
      expect(broadcastCraftActivity).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ itemName: 'Test Bow', rarity: 'rare' }));
    });

    it('counts the XP craft by craft, so that it cannot pass the limit of a window', async () => {
      await give(woodId, 100);

      await order();

      const xp = await getXpInWindow();
      expect(xp).toBeGreaterThan(5000 + 3000);
      expect(xp).toBeLessThanOrEqual(10_000);
    });

    it.each([
      ['the limit of the order', { maxCrafts: 3 }, 100, TURNS, 'limit'],
      ['the materials', {}, 3 * 2 + 1, TURNS, 'materials'],
      ['the turns', {}, 100, 3 * BOW_TURNS + 100, 'turns'],
    ])('ends with %s, and gives what is left over', async (_name, body, wood, turns, end) => {
      await give(woodId, wood);
      await prisma.turnBank.update({ where: { playerId }, data: { currentTurns: turns } });

      const answer = await order(body);

      expect(answer.body).toMatchObject({ order: { finished: 0, end, crafted: { common: 3 } } });
      expect((await getItems(bowId)).map(({ rarity }) => rarity)).toEqual(['common', 'uncommon']);
      expect(await countTurns()).toBe(turns - 3 * BOW_TURNS - 100);
      expect(broadcastCraftActivity).not.toHaveBeenCalled();
    });

    it('needs free slots in the backpack, but none in the stash', async () => {
      await give(woodId, 100, true);
      await giveBows(22);

      await expect(order()).rejects.toMatchObject({ code: 'BACKPACK_FULL', message: 'This order needs 3 free backpack slots.' });
      expect(await countTurns()).toBe(TURNS);
      await order({ destination: 'stash' });

      expect((await getItems(bowId)).filter(({ inStash }) => inStash)).toEqual([{ rarity: 'rare', quantity: 1, inStash: true }]);
    });

    it('pays the guild its share out of the turns that are there', async () => {
      await give(woodId, 100);
      const guild = await prisma.guild.create({ data: { name: 'Crafting test', tag: 'CRTE', seasonId, leaderId: playerId, taxRate: 20 } });
      await prisma.guildMember.create({ data: { guildId: guild.id, playerId } });
      await prisma.turnBank.update({ where: { playerId }, data: { currentTurns: 3 * BOW_TURNS } });

      const { body } = await order();

      expect(body).toMatchObject({ order: { end: 'turns', crafted: { common: 2 } }, turns: { spent: 25, currentTurns: 5 }, tax: { rate: 20 } });
    });

    it('refuses what has no rarity, and an order without materials or turns', async () => {
      await expect(order()).rejects.toMatchObject({ code: 'INSUFFICIENT_ITEMS' });
      await give(woodId, 100);
      await expect(order({ recipeId: plankRecipeId })).rejects.toMatchObject({ code: 'NOT_ORDERABLE' });
      await prisma.turnBank.update({ where: { playerId }, data: { currentTurns: BOW_TURNS - 1 } });
      await expect(order()).rejects.toMatchObject({ code: 'INSUFFICIENT_TURNS' });
      expect(await countWood()).toBe(100);
    });
  });
});
