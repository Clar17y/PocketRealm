import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma, type Prisma } from '@pocketrealm/database';
import { COMBAT_SKILLS, DUNGEON_CONSTANTS, type DungeonMobSlot } from '@pocketrealm/shared';
import { redis } from '../../redis';
import { finishDungeonFight, playDungeonRound, startDungeonFight } from './fight';
import { getDungeonFloor } from './floors';
import { getDungeonRanking } from './ranking';
import { endDungeonRunTx, requireDungeonRun, saveDungeonRunTx } from './run';
import { chooseDungeonBonus, enterDungeon, getDungeonOverview, leaveDungeon } from './visit';

/** These tests need a migrated database on this machine in DATABASE_URL, and leave nothing behind. */
const hasDatabase = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '');

/** A week without other visitors */
const WEEK = '1999-12-27';
const NOW = new Date('1999-12-30T12:00:00Z');
const TURN_COST = 50;

describe.skipIf(!hasDatabase)('the endless dungeon', () => {
  let seasonId: string;
  let zoneId: string;
  let mobFamilyId: string;
  let weakMobId: string;
  let toughMobId: string;
  let deadlyMobId: string;
  let itemTemplateId: string;
  let permanentItemIds: string[];
  let accountIds: string[];
  let playerId: string;
  const player = () => ({ playerId, username: 'Ann', seasonId });

  beforeAll(async () => {
    const season = await prisma.season.create({
      data: { name: 'Dungeon test', status: 'active', startsAt: NOW, endsAt: NOW },
    });
    seasonId = season.id;
    const zone = await prisma.zone.create({ data: { name: 'Dungeon test', seasonId, travelCost: 1, difficulty: 1 } });
    zoneId = zone.id;
    const family = await prisma.mobFamily.create({
      data: {
        name: 'Test Moles', siteNounSmall: 'Hole', siteNounMedium: 'Hole', siteNounLarge: 'Hole',
      },
    });
    mobFamilyId = family.id;
    const mob = { zoneId, level: 1, accuracy: 1000, defence: 0, evasion: 0, damageMin: 1, damageMax: 1, xpReward: 100 };
    weakMobId = (await prisma.mobTemplate.create({ data: { ...mob, name: 'Tired Mole', hp: 1 } })).id;
    toughMobId = (await prisma.mobTemplate.create({ data: { ...mob, name: 'Tough Mole', hp: 10 } })).id;
    deadlyMobId = (await prisma.mobTemplate.create({
      data: { ...mob, name: 'Mole King', hp: 100_000, damageMin: 5000, damageMax: 5000 },
    })).id;
    await prisma.mobFamilyMember.create({ data: { mobFamilyId, mobTemplateId: weakMobId, role: 'trash' } });
    // The monsters drop items of the permanent realm. The player is in a season, which has items of the same names.
    permanentItemIds = [];
    for (const [name, mobTemplateId] of [['Mole Claw', weakMobId], ['Mole Fur', toughMobId]] as const) {
      const item = { name, itemType: 'material', stackable: true };
      const { id } = await prisma.itemTemplate.create({
        data: { ...item, dropTables: { create: { mobTemplateId, dropChance: 0.5, minQuantity: 4, maxQuantity: 4 } } },
      });
      permanentItemIds.push(id);
      await prisma.itemTemplate.create({ data: { ...item, seasonId } });
    }
    itemTemplateId = (await prisma.itemTemplate.findFirstOrThrow({ where: { name: 'Mole Claw', seasonId } })).id;
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    accountIds = [];
    playerId = await createPlayer('Ann', { attributes: { dexterity: 1000 } });
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    await prisma.dungeonFloor.deleteMany({ where: { week: WEEK } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
  });

  afterAll(async () => {
    await prisma.itemTemplate.deleteMany({ where: { OR: [{ seasonId }, { id: { in: permanentItemIds } }] } });
    await prisma.mobTemplate.deleteMany({ where: { zoneId } });
    await prisma.mobFamily.deleteMany({ where: { id: mobFamilyId } });
    await prisma.zone.deleteMany({ where: { seasonId } });
    await prisma.season.deleteMany({ where: { id: seasonId } });
    await prisma.$disconnect();
    redis.disconnect();
  });

  async function createPlayer(username: string, data: Partial<Prisma.PlayerUncheckedCreateInput> = {}) {
    const account = await prisma.account.create({
      data: { email: `${username}.${seasonId}@example.test`, passwordHash: 'hash' },
    });
    accountIds.push(account.id);
    const { id } = await prisma.player.create({ data: { accountId: account.id, username, seasonId, ...data } });
    await prisma.turnBank.create({ data: { playerId: id, currentTurns: 1000, lastRegenAt: NOW } });
    await prisma.playerSkill.createMany({ data: COMBAT_SKILLS.map((skillType) => ({ playerId: id, skillType })) });
    return id;
  }

  /** Decides what waits on a floor, instead of leaving it to the dice. */
  async function setFloor(floor: number, mobTemplateIds: string[]) {
    const mobs = mobTemplateIds.map((mobTemplateId, slot): DungeonMobSlot => ({ slot, mobTemplateId, role: 'trash', prefix: null }));
    await prisma.dungeonFloor.create({
      data: {
        week: WEEK, floor, mobFamilyId,
        mobs: mobs as unknown as Prisma.InputJsonArray,
        bonusOffer: ['keen_edge', 'stout_heart', 'treasure_sense'],
      },
    });
  }

  const countTurns = async () => (await prisma.turnBank.findUniqueOrThrow({ where: { playerId } })).currentTurns;
  const countClaws = async () => (await prisma.item.aggregate({ where: { ownerId: playerId }, _sum: { quantity: true } }))._sum.quantity;
  const giveLoot = (quantity: number) => prisma.dungeonRun.update({
    where: { playerId }, data: { loot: [{ itemTemplateId, quantity }] },
  });
  const claws = (quantity: number) => [{ itemTemplateId, name: 'Mole Claw', itemType: 'material', quantity }];

  describe('floors', () => {
    it('are the same for everybody, even for two who get there at the same moment', async () => {
      const [first, second] = await Promise.all([getDungeonFloor(WEEK, 1), getDungeonFloor(WEEK, 1)]);

      expect(second).toEqual(first);
      expect(first.mobs.length).toBeGreaterThanOrEqual(DUNGEON_CONSTANTS.MOBS_PER_FLOOR.min);
      expect(first.bonusOffer).toHaveLength(3);
    });
  });

  describe('a run', () => {
    it('begins rested and does not touch the HP outside', async () => {
      await setFloor(1, [weakMobId, weakMobId]);
      await prisma.player.update({ where: { id: playerId }, data: { currentHp: 7 } });

      const run = await enterDungeon(playerId);

      expect(run).toMatchObject({ week: WEEK, level: 1, state: 'ready', depth: 0, bonuses: [], loot: [], fight: null });
      expect(run.player.hp).toBe(run.player.maxHp);
      expect(run.nextFloor).toMatchObject({ floor: 1, mobFamilyName: 'Test Moles', turnCost: 2 * TURN_COST });
      expect(await prisma.player.findUniqueOrThrow({ where: { id: playerId } })).toMatchObject({ currentHp: 7 });
      await expect(enterDungeon(playerId)).rejects.toMatchObject({ statusCode: 409, code: 'DUNGEON_RUN_EXISTS' });
    });

    it('goes from a floor over the choice of a bonus to the next floor', async () => {
      await setFloor(1, [weakMobId, weakMobId]);
      await setFloor(2, [weakMobId]);
      await enterDungeon(playerId);

      const result = await finishDungeonFight(player());

      expect(result).toMatchObject({ outcome: 'cleared', floor: 1, byHand: false, payout: null });
      expect(result.turns).toMatchObject({ spent: 2 * TURN_COST });
      expect(result.xpGrants[0]?.xpResult.xpGained).toBeGreaterThan(0);
      expect(result.run).toMatchObject({
        state: 'choosing', depth: 1, bonusOffer: ['keen_edge', 'stout_heart', 'treasure_sense'], loot: result.found,
      });
      await expect(finishDungeonFight(player())).rejects.toMatchObject({ statusCode: 409, code: 'DUNGEON_CHANGED' });
      await expect(chooseDungeonBonus(playerId, 'mending')).rejects.toMatchObject({ statusCode: 400, code: 'BONUS_NOT_OFFERED' });

      const next = await chooseDungeonBonus(playerId, 'stout_heart');

      expect(next).toMatchObject({ state: 'ready', depth: 1, bonuses: ['stout_heart'], bonusOffer: [] });
      expect(next.nextFloor.floor).toBe(2);
      expect(next.player.maxHp).toBeGreaterThan(result.run!.player.maxHp);

      const log = await prisma.activityLog.findFirstOrThrow({ where: { playerId, activityType: 'combat' } });
      expect(log).toMatchObject({
        turnsSpent: 2 * TURN_COST,
        result: { source: 'dungeon_floor', room: 1, outcome: 'cleared', mode: 'auto', mobFamilyName: 'Test Moles' },
      });
      expect(await getDungeonOverview(playerId, seasonId)).toMatchObject({
        week: WEEK, weekEndsAt: '2000-01-03T00:00:00.000Z', run: next, ownRank: { rank: 1, depth: 1, isBot: false },
      });
    });

    it('finds what each monster of the floor drops, as items from the season of the character', async () => {
      await setFloor(11, [weakMobId, toughMobId]);
      await enterDungeon(playerId);
      await prisma.dungeonRun.update({ where: { playerId }, data: { floor: 11 } });

      const { found } = await finishDungeonFight(player());

      // Three times as often as on the first floor, times 1.5 for the template: 4 drops each, or 5. Each drop is 4 pieces.
      const seasonItem = async (name: string) => (await prisma.itemTemplate.findFirstOrThrow({ where: { name, seasonId } })).id;
      const quantity = expect.toSatisfy((pieces: number) => pieces === 16 || pieces === 20);
      expect(found).toEqual([
        { itemTemplateId: await seasonItem('Mole Claw'), name: 'Mole Claw', itemType: 'material', quantity },
        { itemTemplateId: await seasonItem('Mole Fur'), name: 'Mole Fur', itemType: 'material', quantity },
      ]);
    });

    it('pays out everything to a player who leaves', async () => {
      await setFloor(1, [weakMobId]);
      await enterDungeon(playerId);
      await giveLoot(9);

      const { payout, items } = await leaveDungeon(playerId);

      expect(payout).toEqual({ loot: claws(9), pendingLootSessionId: null });
      expect(items.newItemIds).toHaveLength(1);
      expect(await countClaws()).toBe(9);
      await expect(leaveDungeon(playerId)).rejects.toMatchObject({ statusCode: 404, code: 'NO_DUNGEON_RUN' });
    });

    it('keeps what has no room in the backpack', async () => {
      await setFloor(1, [weakMobId]);
      await enterDungeon(playerId);
      await giveLoot(9);
      const blade = await prisma.itemTemplate.create({ data: { name: 'Blade', seasonId, itemType: 'weapon' } });
      await prisma.item.createMany({ data: Array.from({ length: 200 }, () => ({ ownerId: playerId, templateId: blade.id })) });

      // Without a place for the loot, the run goes on
      vi.spyOn(redis, 'set').mockRejectedValueOnce(new Error('No connection'));
      await expect(leaveDungeon(playerId)).rejects.toThrow('No connection');

      const { payout } = await leaveDungeon(playerId);

      expect(payout.pendingLootSessionId).toEqual(expect.any(String));
      await redis.del(`pending_loot:${playerId}:${payout.pendingLootSessionId}`);
    });

    it('costs half of the loot after a defeat, but no HP outside', async () => {
      await setFloor(1, [deadlyMobId]);
      await enterDungeon(playerId);
      await giveLoot(9);

      const result = await finishDungeonFight(player());

      expect(result).toMatchObject({ outcome: 'defeated', run: null, found: [], xpGrants: [] });
      expect(result.payout?.loot).toEqual(claws(5));
      expect(await countClaws()).toBe(5);
      expect(await prisma.player.findUniqueOrThrow({ where: { id: playerId } })).toMatchObject({ isRecovering: false });
      expect(await getDungeonOverview(playerId, seasonId)).toMatchObject({ run: null, ownRank: null });
    });

    it('saves a floor once if two requests play it at the same time', async () => {
      await setFloor(1, [weakMobId]);
      await enterDungeon(playerId);

      const results = await Promise.allSettled([finishDungeonFight(player()), finishDungeonFight(player())]);

      expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(results.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { code: 'DUNGEON_CHANGED' } });
      expect(await countTurns()).toBe(1000 - TURN_COST);
    });

    it('leaves the next run alone if a request for the one before comes late', async () => {
      await setFloor(1, [weakMobId]);
      await enterDungeon(playerId);
      const late = await requireDungeonRun(playerId, 'ready');
      await leaveDungeon(playerId);
      await enterDungeon(playerId);

      for (const change of [endDungeonRunTx, saveDungeonRunTx]) {
        await expect(prisma.$transaction((tx) => change(tx, late))).rejects.toMatchObject({ code: 'DUNGEON_CHANGED' });
      }
      expect(await requireDungeonRun(playerId, 'ready')).toMatchObject({ step: 0 });
    });

    it('does not begin a fight that the player has no turns for', async () => {
      await setFloor(1, [weakMobId]);
      await enterDungeon(playerId);
      await prisma.turnBank.update({ where: { playerId }, data: { currentTurns: TURN_COST - 1 } });

      await expect(startDungeonFight(player())).rejects.toMatchObject({ statusCode: 400 });
      await expect(finishDungeonFight(player())).rejects.toMatchObject({ statusCode: 400 });
      expect(await getDungeonOverview(playerId, seasonId)).toMatchObject({ run: { state: 'ready', depth: 0 } });
    });
  });

  describe('a fight by hand', () => {
    beforeEach(async () => {
      await setFloor(1, [weakMobId, toughMobId]);
      await enterDungeon(playerId);
    });

    it('costs its turns at the start and shows the next move of the template', async () => {
      const { run, turns } = await startDungeonFight(player());

      expect(turns.spent).toBe(2 * TURN_COST);
      expect(run).toMatchObject({ state: 'fighting', fight: { rounds: [], byHand: false } });
      expect(run.fight?.nextAction).toEqual({ actionId: 'light_attack', intendedActionId: 'light_attack' });
      await expect(startDungeonFight(player())).rejects.toMatchObject({ code: 'DUNGEON_CHANGED' });
      expect(await countTurns()).toBe(1000 - 2 * TURN_COST);
    });

    it('plays the chosen move at the chosen target, and goes on from there in the next request', async () => {
      await startDungeonFight(player());

      const first = await playDungeonRound(player(), { action: 'defend' });
      const second = await playDungeonRound(player(), { action: 'light_attack', targetMobSlot: 1 });
      const third = await playDungeonRound(player(), {});
      const rest = await finishDungeonFight(player());

      expect(first).toMatchObject({ outcome: 'ongoing', byHand: true, turns: null, found: [], run: { state: 'fighting' } });
      expect(first.rounds).toMatchObject([{ roundNumber: 1, log: { phases: { playerAttacks: [] } } }]);
      expect(first.run?.player.hp).toBeLessThan(first.run!.player.maxHp);
      expect(second.rounds).toMatchObject([{ roundNumber: 2, log: { phases: { playerAttacks: [{ targetMobId: 'encounter-mob-1' }] } } }]);
      expect(third.rounds).toMatchObject([{ roundNumber: 3, log: { phases: { playerAttacks: [{ actionId: 'light_attack' }] } } }]);
      expect(third.run?.fight?.rounds.map(({ roundNumber }) => roundNumber)).toEqual([1, 2, 3]);
      expect(rest).toMatchObject({ outcome: 'cleared', byHand: true, turns: null, run: { depth: 1 } });
      expect(rest.rounds[0]?.roundNumber).toBe(4);
      expect(await countTurns()).toBe(1000 - 2 * TURN_COST);

      const log = await prisma.activityLog.findFirstOrThrow({ where: { playerId, activityType: 'combat' } });
      expect(log.result).toMatchObject({ mode: 'manual', roundsResolved: 3 + rest.rounds.length });
    });

    it('counts another template in the middle of it as a decision of the player', async () => {
      const useTemplate = async (actionId: string) => {
        await prisma.combatTemplate.updateMany({ where: { playerId }, data: { isActive: false } });
        await prisma.combatTemplate.create({
          data: { playerId, name: actionId, isActive: true, slots: { create: { sortOrder: 0, actionId } } },
        });
      };
      await startDungeonFight(player());
      await useTemplate('defend');

      const first = await playDungeonRound(player(), {});
      await useTemplate('defend');
      const second = await playDungeonRound(player(), {});
      await useTemplate('light_attack');
      const rest = await finishDungeonFight(player());

      expect(first.rounds).toMatchObject([{ log: { phases: { playerAttacks: [] } } }]);
      expect([first, second, rest].map(({ byHand }) => byHand)).toEqual([false, false, true]);
    });

    it('announces strong attacks, which the template can react to', async () => {
      // Whatever the damage: one point can be less than one percent of the HP.
      const condition = { conditionType: 'physical_announced', threshold: 0 } as const;
      await prisma.combatTemplate.create({
        data: {
          playerId, name: 'Careful', isActive: true,
          slots: { create: { sortOrder: 0, actionId: 'defend' } },
          reactions: { create: { sortOrder: 0, actionId: 'counter', ...condition } },
        },
      });
      // The strong one is the last of three moves. The first monster begins with it, the second one with a light one.
      vi.spyOn(Math, 'random').mockReturnValueOnce(0.7).mockReturnValueOnce(0);

      const { run } = await startDungeonFight(player());
      const first = await playDungeonRound(player(), {});
      const second = await playDungeonRound(player(), {});

      const heavyBlow = (mobId: string) => [{ mobId, actionId: 'trash_heavy_blow', damageType: 'physical', expectedDamage: expect.any(Number) }];
      expect(run.fight).toMatchObject({ telegraphs: heavyBlow('encounter-mob-0'), nextAction: { actionId: 'counter' } });
      expect(first).toMatchObject({
        telegraphs: run.fight?.telegraphs,
        byHand: false,
        rounds: [{ log: { phases: { defences: [{ actionId: 'counter' }] }, telegraphs: [] } }],
        run: { fight: { telegraphs: run.fight?.telegraphs, nextAction: { actionId: 'defend' } } },
      });
      // A monster that is stopped loses its next move
      expect(second).toMatchObject({
        rounds: [{ log: { phases: { mobActions: [{ actionId: 'staggered' }, { actionId: 'trash_attack' }] }, telegraphs: heavyBlow('encounter-mob-1') } }],
        run: { fight: { nextAction: { actionId: 'counter' } } },
      });
    });

    it('takes a potion from the backpack in the round that uses it', async () => {
      const potion = await prisma.itemTemplate.create({
        data: {
          name: 'Potion', seasonId, itemType: 'consumable', stackable: true, consumableEffect: { type: 'heal_flat', value: 20 },
        },
      });
      await prisma.item.create({ data: { ownerId: playerId, templateId: potion.id, quantity: 2 } });
      await prisma.dungeonRun.update({ where: { playerId }, data: { hp: 50 } });

      const { run } = await startDungeonFight(player());
      const result = await playDungeonRound(player(), { action: 'use_hp_potion' });

      expect(run.fight?.potions).toEqual({ hp: 2 });
      expect(result.run?.fight?.potions).toEqual({ hp: 1 });
      expect(result.run?.player.hp).toBeGreaterThan(50);
      expect(await prisma.item.findFirstOrThrow({ where: { ownerId: playerId } })).toMatchObject({ quantity: 1 });
    });

    it('refuses a move that the player has not learned', async () => {
      await startDungeonFight(player());

      await expect(playDungeonRound(player(), { action: 'meteor_strike' })).rejects.toMatchObject({ statusCode: 400, code: 'UNKNOWN_ACTION' });
      await expect(playDungeonRound(player(), { action: 'toString' })).rejects.toMatchObject({ statusCode: 400, code: 'UNKNOWN_ACTION' });
    });

    it('costs half of the loot and wears the gear if the player runs away', async () => {
      const cap = await prisma.itemTemplate.create({ data: { name: 'Cap', seasonId, itemType: 'armor', slot: 'head' } });
      const { id } = await prisma.item.create({ data: { ownerId: playerId, templateId: cap.id } });
      await prisma.playerEquipment.create({ data: { playerId, slot: 'head', itemId: id } });
      await giveLoot(8);
      await startDungeonFight(player());
      await playDungeonRound(player(), { action: 'defend' });
      await playDungeonRound(player(), { action: 'defend' });

      const { payout, items } = await leaveDungeon(playerId);

      expect(payout.loot[0]?.quantity).toBe(4);
      expect(items.updatedItemIds).toEqual([id]);
      const { currentDurability, maxDurability } = await prisma.item.findUniqueOrThrow({ where: { id } });
      expect(currentDurability).toBeLessThan(maxDurability!);
    });

    // A fight from before an update goes on after it. So a new field in this list has to be optional. If older fights can't go on
    // without it, give FIGHT_FORM a new name: then their players can at least leave.
    it('is saved with the same fields as by the last version', async () => {
      await startDungeonFight(player());
      await playDungeonRound(player(), { action: 'defend' });

      const { fight } = await prisma.dungeonRun.findUniqueOrThrow({ where: { playerId } });

      const { participant, mobs, ...rest } = fight as { participant: object; mobs: object[] };
      expect([rest, participant, mobs[0]!].map((part) => Object.keys(part).sort().join(' '))).toEqual([
        'attackSkill byHand guildXpBoost initialMobs maximums mobFamilyName potionsConsumed round rounds server telegraphs '
          + 'template threatTable turnCost xpContributions xpReward',
        'activeEffects healTargetPlayerId hp mana manaRegenPerRound maxHp maxMana maxStamina playerId stamina '
          + 'staminaRegenPerRound stats targetMobId templateRound username',
        'actionTemplate activeEffects hp id maxHp mobTemplateId name prefix role stats',
      ]);
    });

    it('can only go on where it began', async () => {
      await startDungeonFight(player());
      await prisma.dungeonRun.update({ where: { playerId }, data: { fight: { server: 'rattle' } } });

      expect((await getDungeonOverview(playerId, seasonId)).run).toMatchObject({ state: 'fighting', fight: null });
      await expect(playDungeonRound(player(), {})).rejects.toMatchObject({ statusCode: 409, code: 'DUNGEON_FIGHT_ELSEWHERE' });
      await expect(finishDungeonFight(player())).rejects.toMatchObject({ statusCode: 409, code: 'DUNGEON_FIGHT_ELSEWHERE' });
      await expect(leaveDungeon(playerId)).resolves.toBeDefined();
    });
  });

  describe('the ranking', () => {
    const record = (id: string, depth: number, reachedAt: string) => prisma.dungeonRecord.create({
      data: { week: WEEK, playerId: id, depth, reachedAt: new Date(reachedAt) },
    });

    it('puts the deepest first, and of two equals the one who was there first', async () => {
      const [ben, cleo] = [await createPlayer('Ben'), await createPlayer('Cleo')];
      await record(playerId, 5, '1999-12-29T10:00:00Z');
      await record(ben, 5, '1999-12-28T10:00:00Z');
      await record(cleo, 30, '1999-12-29T12:00:00Z');

      const { ranking, ownRank } = await getDungeonRanking(WEEK, playerId, seasonId);

      expect(ranking.map(({ rank, username, depth }) => [rank, username, depth])).toEqual([[1, 'Cleo', 30], [2, 'Ben', 5], [3, 'Ann', 5]]);
      expect(ownRank).toEqual({ rank: 3, playerId, username: 'Ann', characterLevel: 1, isBot: false, depth: 5 });
    });

    it('fills up with computer players, who are always at the same depth', async () => {
      for (let i = 0; i < DUNGEON_CONSTANTS.RANKING_SIZE + 1; i++) await createPlayer(`Bot ${i}`, { isBot: true });
      await record(playerId, 1, '1999-12-29T10:00:00Z');

      const { ranking, ownRank } = await getDungeonRanking(WEEK, playerId, seasonId);

      const { lowest, dice } = DUNGEON_CONSTANTS.BOT_DEPTH;
      expect(ranking).toHaveLength(DUNGEON_CONSTANTS.RANKING_SIZE);
      expect(ranking.every(({ isBot, depth }) => isBot && depth >= lowest && depth <= lowest + (dice * dice) / 2)).toBe(true);
      expect(ownRank?.rank).toBe(DUNGEON_CONSTANTS.RANKING_SIZE + 2);
      expect(await getDungeonRanking(WEEK, playerId, seasonId)).toEqual({ ranking, ownRank });
    });

    it('shows a computer player only once it has got there, and nobody from another realm', async () => {
      await createPlayer('Bot', { isBot: true });
      await record(playerId, 1, '1999-12-29T10:00:00Z');

      expect((await getDungeonRanking('2999-12-30', playerId, seasonId)).ranking).toEqual([]);
      expect((await getDungeonRanking(WEEK, playerId, null)).ranking.map((row) => row.playerId)).not.toContain(playerId);
    });
  });
});
