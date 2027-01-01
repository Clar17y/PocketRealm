import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../logger', () => ({ logger: { warn: vi.fn() } }));
vi.mock('../utils/routeHelpers', () => ({ assertCanAct: vi.fn(), trackAchievements: vi.fn() }));
vi.mock('./attributesService', () => ({ getPlayerProgressionState: vi.fn(async () => ({ attributes: { luck: 7 } })) }));
vi.mock('./cacheLootService', () => ({ grantCacheLootTx: vi.fn() }));
vi.mock('./combatStatsService', () => ({ getSkillLevel: vi.fn() }));
vi.mock('./expeditionLockoutService', () => ({ checkActivityLockout: vi.fn() }));
vi.mock('./explorationPersistenceService', async (importOriginal) => ({
  toEncounterSiteRow: (await importOriginal<typeof import('./explorationPersistenceService')>()).toEncounterSiteRow,
}));
vi.mock('./guildTaxService', () => ({ spendWithTaxTx: vi.fn(), taxInfoFromResult: vi.fn(() => null) }));
vi.mock('./inventoryService', () => ({ getInventoryState: vi.fn(async () => ({ availableSlots: 3 })) }));
vi.mock('./pendingLootService', () => ({ storePendingLoot: vi.fn(async () => 'loot-1') }));
vi.mock('./playerActionService', () => ({ inOneGo: vi.fn((_playerId: string, work: () => Promise<unknown>) => work()) }));
vi.mock('./progressService', () => ({ trackProgress: vi.fn(async () => []) }));
vi.mock('./stateUpdateHelpers', () => ({
  buildStateUpdates: vi.fn(async () => ({ gold: 1 })),
  mergeLootIntoStateUpdates: vi.fn(),
}));
vi.mock('./staticDataCacheService', () => ({ getCachedZoneMobFamilies: vi.fn() }));
vi.mock('./turnBankService', () => ({ refundPlayerTurnsTx: vi.fn() }));
vi.mock('./worldEventService', () => ({ startPersonalEventTx: vi.fn(async () => ({ title: 'An effect' })) }));
vi.mock('./zoneExplorationService', () => ({ getExplorationPercent: vi.fn(async () => ({ percent: 50 })) }));

import { ORIGINAL_GAME_NUMBERS, TUTORIAL_SKIPPED, TUTORIAL_STEP_CRAFT, TUTORIAL_STEP_DONE } from '@pocketrealm/shared';
import { mockPrisma } from '../__test__/setup';
import { logger } from '../logger';
import { assertCanAct, trackAchievements } from '../utils/routeHelpers';
import { grantCacheLootTx } from './cacheLootService';
import { getSkillLevel } from './combatStatsService';
import { spendWithTaxTx } from './guildTaxService';
import { storePendingLoot } from './pendingLootService';
import { trackProgress } from './progressService';
import { chooseInRoadScene, getWaitingRoadScene, meetRoadScene } from './roadSceneService';
import { mergeLootIntoStateUpdates } from './stateUpdateHelpers';
import { getCachedZoneMobFamilies } from './staticDataCacheService';
import { refundPlayerTurnsTx } from './turnBankService';
import { startPersonalEventTx } from './worldEventService';

const ZONE = { id: 'zone-1', name: 'Deep Forest', explorationTiers: null };
const NUMBERS = {
  ...ORIGINAL_GAME_NUMBERS,
  'EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN': 0.001,
  'EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN': 0.002,
};
const WALK_ON = { key: 'leave', label: 'Walk on', outcomes: [{ chance: 100, text: 'Nothing happens.' }] };

const sceneRow = (key: string, options: object[] = [{ ...WALK_ON, key: 'stay' }], changes: object = {}) => ({
  key,
  title: `Title of ${key}`,
  text: `Text of ${key}`,
  place: null,
  zones: [],
  afterScene: null,
  afterOption: null,
  options: [...options, WALK_ON],
  ...changes,
});

const family = (name: string, discoveryWeight: number) => ({
  mobFamilyId: `id-of-${name}`,
  discoveryWeight,
  minSize: 'small',
  maxSize: 'small',
  mobFamily: {
    id: `id-of-${name}`,
    name,
    siteNounSmall: 'Camp',
    siteNounMedium: 'Camp',
    siteNounLarge: 'Camp',
    members: [{ role: 'trash', mobTemplate: { id: `mob-of-${name}`, name, zoneId: ZONE.id, explorationTier: 1 } }],
  },
});

const roll = (...values: number[]) => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  for (const value of values) random.mockReturnValueOnce(value);
  return random;
};

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.$transaction.mockImplementation((work: (tx: unknown) => unknown) => work(mockPrisma));
  mockPrisma.player.findUniqueOrThrow.mockResolvedValue({ tutorialStep: TUTORIAL_STEP_DONE });
  mockPrisma.playerRoadScene.findMany.mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('meetRoadScene', () => {
  const explore = (turns = 1_000, numbers = NUMBERS) => meetRoadScene('p1', { place: 'explore', zone: ZONE, turns }, numbers);

  it('draws no random number while the chance is 0', async () => {
    const random = roll();
    expect(await explore(50_000, ORIGINAL_GAME_NUMBERS)).toBeNull();
    expect(random).not.toHaveBeenCalled();
    expect(mockPrisma.playerRoadScene.findMany).not.toHaveBeenCalled();
  });

  it('rolls once for all turns, with the chance of the place', async () => {
    mockPrisma.roadScene.findMany.mockResolvedValue([sceneRow('kettle')]);
    // 1 - 0.999 ^ 1000 = 0.632, and 1 - 0.998 ^ 1000 = 0.865
    roll(0.64);
    expect(await explore()).toBeNull();
    roll(0.63);
    expect(await explore()).toMatchObject({ key: 'kettle' });
    roll(0.86);
    expect(await meetRoadScene('p1', { place: 'travel', zone: ZONE, turns: 1_000 }, NUMBERS)).toMatchObject({ key: 'kettle' });
  });

  it('keeps the tutorial free of scenes, but not for those who have skipped it', async () => {
    mockPrisma.roadScene.findMany.mockResolvedValue([sceneRow('kettle')]);
    roll();
    mockPrisma.player.findUniqueOrThrow.mockResolvedValue({ tutorialStep: TUTORIAL_STEP_CRAFT });
    expect(await explore()).toBeNull();
    mockPrisma.player.findUniqueOrThrow.mockResolvedValue({ tutorialStep: TUTORIAL_SKIPPED });
    expect(await explore()).toMatchObject({ key: 'kettle' });
  });

  it('lets a scene wait that fits here, and tells nothing about how it ends', async () => {
    roll(0, 0.9);
    mockPrisma.roadScene.findMany.mockResolvedValue([
      sceneRow('elsewhere', undefined, { zones: ['Haunted Marsh'] }),
      sceneRow('first'),
      sceneRow('kettle', [{ key: 'look', label: 'Look inside', cost: { turns: 20 }, outcomes: [{ chance: 100, gold: 50, text: 'Soup!' }] }]),
      sceneRow('on_a_journey', undefined, { place: 'travel' }),
    ]);

    expect(await explore()).toEqual({
      key: 'kettle',
      title: 'Title of kettle',
      text: 'Text of kettle',
      zone: { id: 'zone-1', name: 'Deep Forest' },
      options: [
        { key: 'look', label: 'Look inside', cost: { turns: 20 }, outcomes: [{ chance: 100, gold: 50 }] },
        { key: 'leave', label: 'Walk on', outcomes: [{ chance: 100 }] },
      ],
    });
    expect(mockPrisma.playerRoadScene.upsert).toHaveBeenCalledExactlyOnceWith({
      where: { playerId_sceneKey: { playerId: 'p1', sceneKey: 'kettle' } },
      create: { playerId: 'p1', sceneKey: 'kettle', zoneId: 'zone-1', metAt: expect.any(Date) },
      update: { zoneId: 'zone-1', times: { increment: 1 }, metAt: expect.any(Date), choice: null, chosenAt: null },
    });
  });

  it('comes back to the scene that is still waiting', async () => {
    roll();
    mockPrisma.playerRoadScene.findMany.mockResolvedValue([{ scene: sceneRow('kettle'), zone: { id: 'zone-2', name: 'Forest Edge' } }]);

    expect(await explore()).toMatchObject({ key: 'kettle', zone: { id: 'zone-2', name: 'Forest Edge' } });
    expect(mockPrisma.playerRoadScene.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { playerId: 'p1', choice: null } }));
    expect(mockPrisma.playerRoadScene.upsert).not.toHaveBeenCalled();
  });

  it('leaves behind on a journey what waited before, although its row is still there', async () => {
    roll();
    mockPrisma.roadScene.findMany.mockResolvedValue([sceneRow('kettle')]);
    mockPrisma.playerRoadScene.findMany.mockImplementation(async ({ where }: { where: { choice: unknown } }) => (
      where.choice === null ? [{ scene: sceneRow('bridge'), zone: ZONE }] : []));

    expect(await meetRoadScene('p1', { place: 'travel', zone: ZONE, turns: 1_000 }, NUMBERS)).toMatchObject({ key: 'kettle' });
    expect(mockPrisma.playerRoadScene.findMany).toHaveBeenCalledExactlyOnceWith({ where: { playerId: 'p1', choice: { not: null } } });
  });

  it('leaves out a scene with something in it that this server cannot do', async () => {
    roll();
    const newer = sceneRow('newer', [{ key: 'fly', label: 'Fly', outcomes: [{ chance: 100, wings: 2, text: 'Up!' }] }]);
    mockPrisma.roadScene.findMany.mockResolvedValue([newer]);
    expect(await explore()).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ sceneKey: 'newer' }), expect.any(String));

    mockPrisma.playerRoadScene.findMany.mockResolvedValue([
      { scene: newer, zone: ZONE },
      { scene: sceneRow('kettle'), zone: ZONE },
    ]);
    expect(await getWaitingRoadScene('p1')).toMatchObject({ key: 'kettle' });
  });
});

describe('chooseInRoadScene', () => {
  const choose = async (option: string, sceneKey = 'kettle') => {
    const { body } = await chooseInRoadScene({ player: { playerId: 'p1' }, body: { sceneKey, option } } as never);
    return body;
  };
  const wait = (options: object[], changes: object = {}) => mockPrisma.playerRoadScene.findUnique.mockResolvedValue({
    sceneKey: 'kettle', choice: null, zone: ZONE, scene: sceneRow('kettle', options), ...changes,
  });
  const TURNS = { currentTurns: 900, timeToCapMs: 5, lastRegenAt: '2027-01-01T00:00:00.000Z' };

  beforeEach(() => {
    roll();
    vi.mocked(assertCanAct).mockResolvedValue({ currentHp: 50, maxHp: 80 } as never);
    vi.mocked(getCachedZoneMobFamilies).mockResolvedValue([family('Wolves', 30), family('Bandits', 70)] as never);
    vi.mocked(spendWithTaxTx).mockImplementation(async (_tx, _playerId, turns) => ({
      turnSpend: { ...TURNS, previousTurns: 900 + turns, spent: turns },
    }) as never);
    mockPrisma.playerRoadScene.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
  });

  it('takes the price, draws an outcome by its chance and tells how it ends', async () => {
    wait([{
      key: 'look',
      label: 'Look inside',
      cost: { gold: 30, turns: 20 },
      outcomes: [
        { chance: 40, gold: 100, text: 'A coin.' },
        { chance: 60, text: 'Soup.' },
      ],
    }]);

    roll(0.39);
    expect(await choose('look')).toEqual({
      text: 'A coin.',
      gold: 100,
      turnsWon: 0,
      health: 0,
      cache: null,
      camp: null,
      effect: null,
      turns: TURNS,
      tax: null,
      stateUpdates: { gold: 1 },
    });
    expect(spendWithTaxTx).toHaveBeenCalledWith(mockPrisma, 'p1', 20);
    expect(mockPrisma.playerRoadScene.updateMany).toHaveBeenCalledWith({
      where: { playerId: 'p1', sceneKey: 'kettle', choice: null },
      data: { choice: 'look', chosenAt: expect.any(Date) },
    });
    expect(mockPrisma.player.updateMany).toHaveBeenCalledWith({
      where: { id: 'p1', gold: { gte: 30 } },
      data: { gold: { increment: 70 } },
    });
    expect(trackAchievements).toHaveBeenCalledWith('p1', { totalTurnsSpent: 20 });

    roll(0.41);
    expect(await choose('look')).toMatchObject({ text: 'Soup.', gold: 0 });
    expect(mockPrisma.player.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: { gold: { increment: -30 } } }));
  });

  it('gives back only as many turns as the bank holds', async () => {
    wait([{ key: 'ride', label: 'Ride', outcomes: [{ chance: 100, turns: 120, text: 'Fast.' }] }]);
    const full = { ...TURNS, previousTurns: 900, currentTurns: 1_000 };
    vi.mocked(refundPlayerTurnsTx).mockResolvedValue(full as never);

    expect(await choose('ride')).toMatchObject({ turnsWon: 100, turns: { currentTurns: 1_000 } });
    expect(refundPlayerTurnsTx).toHaveBeenCalledWith(mockPrisma, 'p1', 120);
    expect(trackAchievements).not.toHaveBeenCalled();
  });

  it.each([
    [-0.5, 10, -40],
    [-0.9, 1, -49],
    [0.3, 74, 24],
    [1, 80, 30],
  ])('changes the health by %s of the maximum, but never to 0', async (share, currentHp, health) => {
    wait([{ key: 'drink', label: 'Drink', outcomes: [{ chance: 100, health: share, text: 'Hm.' }] }]);

    expect(await choose('drink')).toMatchObject({ health });
    expect(mockPrisma.player.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { gold: { increment: 0 }, currentHp, lastHpRegenAt: expect.any(Date) },
    }));
  });

  it('opens a hidden cache of the zone', async () => {
    wait([{ key: 'dig', label: 'Dig', outcomes: [{ chance: 100, cache: true, text: 'A box.' }] }]);
    const found = { materials: [{ itemTemplateId: 'm1', name: 'Wolf Pelt', quantity: 2 }], soulboundItem: null };
    vi.mocked(grantCacheLootTx).mockResolvedValue({
      ...found, newItemIds: ['i1'], updatedItemIds: ['i2'], overflow: [{ itemTemplateId: 'm2' }],
    } as never);
    vi.mocked(trackProgress).mockResolvedValueOnce([{ questId: 'q1' }] as never);
    roll(0, 0.31);

    expect(await choose('dig')).toMatchObject({ cache: found, pendingLootSessionId: 'loot-1', questProgress: [{ questId: 'q1' }] });
    expect(grantCacheLootTx).toHaveBeenCalledWith(mockPrisma, {
      playerId: 'p1', zoneId: 'zone-1', mobFamilyId: 'id-of-Bandits', luck: 7, availableSlots: 3,
    });
    expect(storePendingLoot).toHaveBeenCalledWith('p1', [{ itemTemplateId: 'm2' }]);
    expect(trackProgress).toHaveBeenCalledWith('p1', 'chest_open', 1);
    expect(mergeLootIntoStateUpdates).toHaveBeenCalledWith('p1', ['i1'], ['i2'], { gold: 1 });
  });

  it('shows the way to a camp of the family', async () => {
    wait([{ key: 'ask', label: 'Ask', outcomes: [{ chance: 100, camp: 'Bandits', text: 'Over there.' }] }]);

    const { camp } = await choose('ask') as { camp: object };

    const { data } = mockPrisma.encounterSite.create.mock.calls[0][0];
    expect(data).toMatchObject({ playerId: 'p1', zoneId: 'zone-1', mobFamilyId: 'id-of-Bandits', size: 'small' });
    expect(data.mobs.mobs[0]).toMatchObject({ mobTemplateId: 'mob-of-Bandits' });
    expect(camp).toEqual({
      encounterSiteId: data.id,
      mobFamilyId: 'id-of-Bandits',
      siteName: data.name,
      size: 'small',
      totalMobs: data.mobs.mobs.length,
    });
  });

  it('has an effect on the zone of the scene, only for this player', async () => {
    const effect = { title: 'A Bandit\'s Word', type: 'spawn_rate_down', value: 0.5, family: 'Bandits', hours: 24 };
    wait([{ key: 'help', label: 'Help', outcomes: [{ chance: 100, effect, text: 'He nods.' }] }]);

    expect(await choose('help')).toMatchObject({ effect: { title: 'An effect' } });
    expect(startPersonalEventTx).toHaveBeenCalledWith(mockPrisma, {
      playerId: 'p1',
      zoneId: 'zone-1',
      source: 'kettle',
      title: 'A Bandit\'s Word',
      description: 'He nods.',
      effectType: 'spawn_rate_down',
      effectValue: 0.5,
      targetFamily: 'id-of-Bandits',
      targetResource: null,
    }, 24);
  });

  it('lets nobody choose twice', async () => {
    wait([WALK_ON], { choice: 'leave' });
    await expect(choose('leave')).rejects.toMatchObject({ statusCode: 409, code: 'SCENE_IS_OVER' });
    mockPrisma.playerRoadScene.findUnique.mockResolvedValue(null);
    await expect(choose('leave')).rejects.toMatchObject({ statusCode: 409, code: 'SCENE_IS_OVER' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    // Another server was faster.
    wait([WALK_ON]);
    mockPrisma.playerRoadScene.updateMany.mockResolvedValue({ count: 0 });
    await expect(choose('leave')).rejects.toMatchObject({ statusCode: 409, code: 'SCENE_IS_OVER' });
    expect(mockPrisma.player.updateMany).not.toHaveBeenCalled();
  });

  it('refuses what the player cannot do or pay', async () => {
    wait([{
      key: 'mend',
      label: 'Mend it',
      needs: { skill: 'woodcutting', level: 8 },
      cost: { gold: 30 },
      outcomes: [{ chance: 100, text: 'Done.' }],
    }]);

    await expect(choose('fly')).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_OPTION' });
    vi.mocked(getSkillLevel).mockResolvedValue(7);
    await expect(choose('mend')).rejects.toMatchObject({ statusCode: 400, code: 'INSUFFICIENT_LEVEL' });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();

    vi.mocked(getSkillLevel).mockResolvedValue(8);
    mockPrisma.player.updateMany.mockResolvedValue({ count: 0 });
    await expect(choose('mend')).rejects.toMatchObject({ statusCode: 400, code: 'INSUFFICIENT_GOLD' });
  });
});
