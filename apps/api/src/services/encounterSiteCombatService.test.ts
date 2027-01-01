import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import { beforeEach, describe, it, expect, onTestFinished, vi } from 'vitest';
import type {
  BossActiveEffect,
  CombatantStats,
  CombatTemplateSlotData,
  RaidParticipant,
  RaidParticipantResult,
  ExpeditionMobState,
  PlayerAttackEntry,
  EncounterMobSlot,
} from '@pocketrealm/shared';
import { makeEncounterMobId, ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';

const databaseMocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    encounterSite: {
      findFirst: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    activityLog: {
      create: vi.fn(),
    },
    player: {
      update: vi.fn(),
    },
  };
  return {
    tx,
    prisma: {
      encounterSite: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      mobTemplate: {
        findMany: vi.fn(),
      },
      mobFamily: {
        findUnique: vi.fn(),
      },
      player: {
        update: vi.fn(),
      },
      $transaction: vi.fn(),
    },
  };
});

const redisMock = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
}));

const combatOrchestrationMocks = vi.hoisted(() => ({
  fetchFreshTemplateData: vi.fn(),
  preparePlayerForCombat: vi.fn(),
  applyGuildCombatModifiers: vi.fn(),
  splitAndGrantXp: vi.fn(),
}));

const guardMocks = vi.hoisted(() => ({
  assertCanAct: vi.fn(),
  assertInZone: vi.fn(),
  handleCombatDefeat: vi.fn(),
}));

const potionMocks = vi.hoisted(() => ({
  templateHasPotionActions: vi.fn(),
  buildPotionPool: vi.fn(),
}));

const worldEventMocks = vi.hoisted(() => ({
  getActiveEventsForZone: vi.fn(),
  getActiveWorldWideEvents: vi.fn(),
  computeZoneModifiers: vi.fn(),
}));

const progressMocks = vi.hoisted(() => ({
  trackProgress: vi.fn(),
}));

const routeHelperMocks = vi.hoisted(() => ({
  parseEncounterSiteMobs: vi.fn(),
  serializeEncounterSiteMobs: vi.fn(),
  countEncounterSiteState: vi.fn(),
  getNextUnfinishedRoom: vi.fn(),
  getAllAliveMobsInRoom: vi.fn(),
  applyEncounterSiteDecayAndPersist: vi.fn(),
  applyEncounterSiteDecayInMemory: vi.fn(),
}));

const serviceMocks = vi.hoisted(() => ({
  getGameNumbers: vi.fn(),
  spendPlayerTurnsTx: vi.fn(),
  setAllResources: vi.fn(),
  getHpState: vi.fn(),
  grantEncounterSiteChestRewardsTx: vi.fn(),
  getInventoryState: vi.fn(),
  deductConsumedPotions: vi.fn(),
  degradeEquippedDurabilityByHits: vi.fn(),
  getEquipmentStats: vi.fn(),
  getPlayerProgressionState: vi.fn(),
  storePendingLoot: vi.fn(),
}));

// Mock DB modules so tests don't require JWT_SECRET / DB connection
vi.mock('@pocketrealm/database', () => ({ prisma: databaseMocks.prisma, Prisma: {} }));
vi.mock('../redis', () => ({ redis: redisMock }));
vi.mock('../middleware/errorHandler', () => ({
  AppError: class extends Error {
    statusCode: number;
    code?: string;

    constructor(statusCode: number, message: string, code?: string) {
      super(message);
      this.statusCode = statusCode;
      this.code = code;
    }
  },
}));
vi.mock('./combatOrchestrationService', () => combatOrchestrationMocks);
vi.mock('./progressService', () => progressMocks);
vi.mock('../utils/routeHelpers', () => guardMocks);
vi.mock('./gameNumbersService', () => ({ getGameNumbers: serviceMocks.getGameNumbers }));
vi.mock('./turnBankService', () => ({ spendPlayerTurnsTx: serviceMocks.spendPlayerTurnsTx }));
vi.mock('./hpService', () => ({ getHpState: serviceMocks.getHpState }));
vi.mock('./resourceService', () => ({ setAllResources: serviceMocks.setAllResources }));
vi.mock('./chestService', () => ({ grantEncounterSiteChestRewardsTx: serviceMocks.grantEncounterSiteChestRewardsTx }));
vi.mock('./inventoryService', () => ({ getInventoryState: serviceMocks.getInventoryState }));
vi.mock('./pendingLootService', () => ({ storePendingLoot: serviceMocks.storePendingLoot }));
vi.mock('./activityLogService', () => ({}));
vi.mock('./potionService', () => ({
  deductConsumedPotions: serviceMocks.deductConsumedPotions,
  templateHasPotionActions: potionMocks.templateHasPotionActions,
  buildPotionPool: potionMocks.buildPotionPool,
}));
vi.mock('./stateUpdateHelpers', () => ({}));
vi.mock('./worldEventService', () => worldEventMocks);
vi.mock('./durabilityService', () => ({ degradeEquippedDurabilityByHits: serviceMocks.degradeEquippedDurabilityByHits }));
vi.mock('./xpService', () => ({}));
vi.mock('./buffService', () => ({}));
vi.mock('./zoneExplorationService', () => ({}));
vi.mock('./statsService', () => ({}));
vi.mock('./equipmentService', () => ({ getEquipmentStats: serviceMocks.getEquipmentStats }));
vi.mock('./attributesService', () => ({ getPlayerProgressionState: serviceMocks.getPlayerProgressionState }));
vi.mock('./combat/helpers', () => routeHelperMocks);

import {
  resolveEncounterRoomCombat,
  computeDefeatedMobXp,
  accumulateEncounterSiteXpContribution,
  createEncounterSiteXpContributions,
  autoResolveEncounterRoom,
  isManualCombatSessionPersistenceError,
  startManualEncounterRoom,
  resolveManualEncounterRound,
} from './encounterSiteCombatService';
import {
  beginEncounterFight,
  countDefeatedPromotedEncounterRoles,
  toInitialMobSnapshot,
  type RoundChoice,
  type RoundSnapshot,
} from './encounterSiteCombatCore';
import type { SiteFight } from './encounterSiteFight';
import { trackEncounterSiteKillProgress } from './encounterSiteProgressService';

beforeEach(() => {
  vi.resetAllMocks();
  databaseMocks.prisma.$transaction.mockImplementation(async (callback) => callback(databaseMocks.tx));
  databaseMocks.prisma.mobFamily.findUnique.mockResolvedValue({ name: 'Goblins' });
  routeHelperMocks.parseEncounterSiteMobs.mockImplementation((mobs) => mobs);
  routeHelperMocks.serializeEncounterSiteMobs.mockImplementation((mobs) => mobs);
  routeHelperMocks.countEncounterSiteState.mockImplementation((mobs) => ({
    alive: mobs.filter((mob: { status: string }) => mob.status === 'alive').length,
  }));
  routeHelperMocks.getNextUnfinishedRoom.mockImplementation((mobs: EncounterMobSlot[], startRoom: number) =>
    mobs.find(({ room, status }) => room >= startRoom && status === 'alive')?.room ?? null,
  );
  routeHelperMocks.getAllAliveMobsInRoom.mockImplementation((mobs, room) =>
    mobs.filter((mob: { room?: number; status: string }) => (mob.room ?? 1) === room && mob.status === 'alive'),
  );
  routeHelperMocks.applyEncounterSiteDecayAndPersist.mockImplementation(async (site) => ({ mobs: site.mobs }));
  routeHelperMocks.applyEncounterSiteDecayInMemory.mockImplementation((mobs) => ({ mobs }));
  guardMocks.assertCanAct.mockResolvedValue({ currentHp: 100, maxHp: 100 });
  guardMocks.assertInZone.mockResolvedValue(undefined);
  guardMocks.handleCombatDefeat.mockResolvedValue({ fleeResult: null, respawnedTo: null });
  potionMocks.templateHasPotionActions.mockReturnValue(false);
  potionMocks.buildPotionPool.mockResolvedValue([]);
  worldEventMocks.getActiveEventsForZone.mockResolvedValue([]);
  worldEventMocks.getActiveWorldWideEvents.mockResolvedValue([]);
  worldEventMocks.computeZoneModifiers.mockReturnValue({ mobHpMultiplier: 1, mobDamageMultiplier: 1 });
  serviceMocks.getGameNumbers.mockResolvedValue({ ...ORIGINAL_GAME_NUMBERS, 'COMBAT_CONSTANTS.ENCOUNTER_TURN_COST': 70 });
  serviceMocks.spendPlayerTurnsTx.mockResolvedValue({ spent: 1 });
  serviceMocks.setAllResources.mockResolvedValue(undefined);
  serviceMocks.getHpState.mockResolvedValue({ currentHp: 0, maxHp: 100 });
  serviceMocks.getInventoryState.mockResolvedValue({ availableSlots: 10 });
  serviceMocks.deductConsumedPotions.mockResolvedValue({ deducted: [] });
  serviceMocks.degradeEquippedDurabilityByHits.mockResolvedValue([]);
  serviceMocks.getEquipmentStats.mockResolvedValue(makeEquipmentStats());
  serviceMocks.getPlayerProgressionState.mockResolvedValue(makeProgression());
  serviceMocks.grantEncounterSiteChestRewardsTx.mockResolvedValue({
    chestRarity: 'common',
    materialRolls: 0,
    loot: [],
    recipeUnlocked: null,
    overflow: [],
    slotsConsumed: 0,
    newItemIds: [],
    updatedItemIds: [],
  });
  serviceMocks.storePendingLoot.mockResolvedValue('pending-session-1');
  combatOrchestrationMocks.preparePlayerForCombat.mockResolvedValue(makeCombatPrep());
  combatOrchestrationMocks.applyGuildCombatModifiers.mockReturnValue(undefined);
  combatOrchestrationMocks.fetchFreshTemplateData.mockResolvedValue({
    playerTemplate: [DEFEND],
    actionDefinitions: BASE_ACTION_DEFINITIONS,
  });
  combatOrchestrationMocks.splitAndGrantXp.mockResolvedValue([]);
  progressMocks.trackProgress.mockResolvedValue([]);
  redisMock.get.mockResolvedValue(null);
  redisMock.set.mockResolvedValue('OK');
  redisMock.del.mockResolvedValue(1);
});

// ---------------------------------------------------------------------------
// Test helpers (mirrors raidRoundResolver.test.ts pattern)
// ---------------------------------------------------------------------------

function makeStats(overrides: Partial<CombatantStats> = {}): CombatantStats {
  return {
    hp: 100, maxHp: 100, attack: 20, accuracy: 10, defence: 5,
    magicDefence: 3, dodge: 5, evasion: 0, damageMin: 8, damageMax: 12,
    speed: 0, critChance: 0, critDamage: 0, damageType: 'physical',
    ...overrides,
  };
}

function makeParticipant(overrides: Partial<RaidParticipant> = {}): RaidParticipant {
  return {
    playerId: 'test-player',
    stats: makeStats(),
    template: [{ actionId: 'normal_attack', sortOrder: 0 }],
    actionDefinitions: { ...BASE_ACTION_DEFINITIONS },
    hp: 500,
    maxHp: 500,
    stamina: 100,
    maxStamina: 100,
    staminaRegenPerRound: 10,
    mana: 50,
    maxMana: 50,
    manaRegenPerRound: 5,
    templateRound: 1,
    activeEffects: [],
    healTargetPlayerId: null,
    availablePotions: [],
    ...overrides,
  };
}

function makeEquipmentStats(overrides: Partial<{
  attack: number;
  rangedPower: number;
  magicPower: number;
  accuracy: number;
  armor: number;
  magicDefence: number;
  health: number;
  dodge: number;
  luck: number;
  critChance: number;
  critDamage: number;
  inventorySlots: number;
}> = {}) {
  return {
    attack: 1000,
    rangedPower: 0,
    magicPower: 0,
    accuracy: 1000,
    armor: 0,
    magicDefence: 0,
    health: 0,
    dodge: 0,
    luck: 0,
    critChance: 0,
    critDamage: 0,
    inventorySlots: 0,
    ...overrides,
  };
}

function makeProgression(attributes = { vitality: 0, strength: 100, dexterity: 0, intelligence: 0, luck: 0, evasion: 0 }) {
  return {
    characterXp: 0,
    characterLevel: 1,
    attributePoints: 0,
    attributes,
  };
}

function makeCombatPrep(overrides: {
  attackLevel?: number;
  progression?: ReturnType<typeof makeProgression>;
  equipmentStats?: ReturnType<typeof makeEquipmentStats>;
} = {}) {
  return {
    attackSkill: 'melee',
    attackLevel: overrides.attackLevel ?? 100,
    progression: overrides.progression ?? makeProgression(),
    equipmentStats: overrides.equipmentStats ?? makeEquipmentStats(),
    guildMods: { combatDamage: 0, defenseBoost: 0, xpBoost: 0 },
    perActionScaling: {},
    playerTemplate: [{ actionId: 'normal_attack', sortOrder: 0 }],
    potionPool: [],
    resources: {
      stamina: 100,
      maxStamina: 100,
      staminaRegenPerRound: 10,
      mana: 50,
      maxMana: 50,
      manaRegenPerRound: 5,
    },
    unlockedActions: [],
  };
}

function makeMob(overrides: Partial<ExpeditionMobState> = {}): ExpeditionMobState {
  return {
    id: 'encounter-mob-1',
    mobTemplateId: 'goblin',
    name: 'Goblin',
    prefix: null,
    hp: 50,
    maxHp: 50,
    stats: makeStats({ damageMin: 5, damageMax: 10, dodge: 2, defence: 3, magicDefence: 1 }),
    actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
    activeEffects: [],
    ...overrides,
  };
}

function makeEncounterSlot(slot: number, overrides: Partial<EncounterMobSlot> = {}): EncounterMobSlot {
  return {
    slot,
    mobTemplateId: 'goblin',
    role: 'trash',
    prefix: null,
    status: 'alive',
    room: 1,
    ...overrides,
  };
}

function mockAutoEncounterSite(
  playerId: string,
  siteId: string,
  siteMobs: EncounterMobSlot[],
  txMobs: EncounterMobSlot[] = siteMobs,
) {
  const discoveredAt = new Date('2026-01-01T00:00:00.000Z');
  databaseMocks.prisma.encounterSite.findFirst.mockResolvedValue({
    id: siteId,
    playerId,
    name: 'Test Site',
    zoneId: 'zone-1',
    mobFamilyId: 'family-1',
    discoveredAt,
    mobs: siteMobs,
    currentRoom: 1,
    totalRooms: 1,
    roomStrategy: [],
    mobFamily: { name: 'Goblins' },
    zone: { name: 'Test Zone' },
  });
  databaseMocks.tx.encounterSite.findFirst.mockResolvedValue({
    id: siteId,
    playerId,
    mobFamilyId: 'family-1',
    size: 'small',
    discoveredAt,
    mobs: txMobs,
    currentRoom: 1,
    totalRooms: 1,
    roomStrategy: [],
  });
  databaseMocks.prisma.mobTemplate.findMany.mockResolvedValue([{
    id: 'goblin',
    name: 'Goblin',
    hp: 1,
    zoneId: 'zone-1',
    level: 1,
    accuracy: 0,
    defence: 0,
    magicDefence: 0,
    evasion: 0,
    damageMin: 1,
    damageMax: 1,
    damageType: 'physical',
    xpReward: 20,
    encounterWeight: 1,
    spellPattern: [],
  }]);
}

/** The same room ends on another server, while the fight here waits for the player. */
function finishRoomElsewhere(roomMobs: EncounterMobSlot[]) {
  const site = {
    mobFamilyId: 'family-1',
    zoneId: 'zone-1',
    discoveredAt: new Date(),
    totalRooms: 2,
    roomStrategy: [],
  };
  databaseMocks.tx.encounterSite.findFirst.mockResolvedValue({ ...site, currentRoom: 1, mobs: roomMobs });
  databaseMocks.tx.$queryRaw.mockImplementation(async () => {
    databaseMocks.tx.encounterSite.findFirst.mockResolvedValue({
      ...site,
      currentRoom: 2,
      mobs: [...roomMobs.map(mob => ({ ...mob, status: 'defeated' })), makeEncounterSlot(9, { room: 2 })],
    });
    return [];
  });
}

async function expectNothingPaid(fight: Promise<unknown>) {
  await expect(fight).rejects.toMatchObject({ statusCode: 409, code: 'ENCOUNTER_SITE_UNAVAILABLE' });
  expect(serviceMocks.spendPlayerTurnsTx).not.toHaveBeenCalled();
  expect(serviceMocks.grantEncounterSiteChestRewardsTx).not.toHaveBeenCalled();
  expect(serviceMocks.setAllResources).not.toHaveBeenCalled();
  expect(combatOrchestrationMocks.splitAndGrantXp).not.toHaveBeenCalled();
  expect(progressMocks.trackProgress).not.toHaveBeenCalled();
}

const DEFEND: Omit<CombatTemplateSlotData, 'id'> = { actionId: 'defend', sortOrder: 0 };
const ROUND = { roundNumber: 1, log: { round: 1, phases: { playerAttacks: [], mobActions: [] } } } as unknown as RoundSnapshot;

/** Has 10 health and only rests. */
function makeIdleMob(overrides: Partial<ExpeditionMobState> = {}): ExpeditionMobState {
  return makeMob({
    hp: 10,
    maxHp: 10,
    stats: makeStats({ damageMin: 0, damageMax: 0, dodge: 0, defence: 0, magicDefence: 0 }),
    actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
    ...overrides,
  });
}

/** Brings down whoever has no more health than this at the end of the next round. Nothing about it is left to chance. */
function makeBurn(damagePerRound: number): BossActiveEffect {
  return {
    name: 'Arcane Burn',
    stat: 'attack',
    modifier: 0,
    roundsRemaining: 1,
    damagePerRound,
    dotDamageType: 'magic',
    sourceScalingStat: 'magic',
  };
}

/** Falls at the end of the next round. */
function makeBurningMob(overrides: Partial<ExpeditionMobState> = {}): ExpeditionMobState {
  return makeIdleMob({ activeEffects: [makeBurn(10)], ...overrides });
}

/** A fight in the first room of a site. The template of its player only defends. */
function makeSiteFight(overrides: Partial<SiteFight> = {}): SiteFight {
  const mobs = overrides.mobs ?? [makeIdleMob()];
  return {
    ...beginEncounterFight(makeParticipant({ template: [DEFEND], hp: 100, maxHp: 100, stats: makeStats({ damageMin: 0, damageMax: 0 }) }), mobs),
    fightId: 'fight-1',
    siteId: 'site-1',
    siteName: 'Test Site',
    zoneId: 'zone-1',
    zoneName: 'Test Zone',
    mobFamilyId: 'family-1',
    mobFamilyName: 'Goblins',
    currentRoom: 1,
    totalRooms: 1,
    roomMobSlots: mobs.map((_mob, i) => makeEncounterSlot(i + 1)),
    mobXpByEncounterMobId: Object.fromEntries(mobs.map(({ id }) => [id, 20])),
    initialMobs: toInitialMobSnapshot(mobs),
    telegraphs: [],
    rounds: [],
    byHand: false,
    attackSkill: 'melee',
    guildXpBoost: 0,
    // Another price than the 70 turns of now
    turnCost: 130,
    ...overrides,
  };
}

/** Leaves a fight open at a site with these monsters. */
function leaveOpen(fight: SiteFight, siteMobs: EncounterMobSlot[] = fight.roomMobSlots) {
  mockAutoEncounterSite('test-player', 'site-1', siteMobs);
  redisMock.get.mockResolvedValue(JSON.stringify(fight));
}

const readSavedFight = () => JSON.parse(redisMock.set.mock.calls[0]![1]) as SiteFight;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('resolveEncounterRoomCombat', () => {
  it('returns cleared outcome when player defeats all mobs', () => {
    // Player with very high damage, mob with very low HP
    const participant = makeParticipant({
      stats: makeStats({ damageMin: 1000, damageMax: 1000, accuracy: 1000 }),
    });
    const mobs = [
      makeMob({ id: 'encounter-mob-1', hp: 1, maxHp: 1 }),
    ];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS);

    expect(result.outcome).toBe('cleared');
    expect(result.roundsResolved).toBeGreaterThan(0);
    expect(result.mobResults).toHaveLength(1);
    expect(result.mobResults[0]!.alive).toBe(false);
    expect(result.playerHpAfter).toBeGreaterThan(0);
  });

  it('returns defeated outcome when mobs kill the player', () => {
    // Extremely weak player, very strong mob
    const participant = makeParticipant({
      hp: 1,
      maxHp: 1,
      stats: makeStats({ hp: 1, maxHp: 1 }),
    });
    const mobs = [
      makeMob({
        id: 'encounter-mob-1',
        hp: 10000,
        maxHp: 10000,
        stats: makeStats({ damageMin: 9999, damageMax: 9999, accuracy: 9999, defence: 0, magicDefence: 0, dodge: 0, evasion: 0 }),
      }),
    ];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS);

    expect(result.outcome).toBe('defeated');
    expect(result.playerHpAfter).toBeLessThanOrEqual(0);
    expect(result.mobResults[0]!.alive).toBe(true);
  });

  it('clears multiple weak mobs with high damage player', () => {
    const participant = makeParticipant({
      stats: makeStats({ damageMin: 1000, damageMax: 1000, accuracy: 1000 }),
    });
    const mobs = [
      makeMob({ id: 'encounter-mob-1', hp: 1, maxHp: 1 }),
      makeMob({ id: 'encounter-mob-2', hp: 1, maxHp: 1 }),
      makeMob({ id: 'encounter-mob-3', hp: 1, maxHp: 1 }),
    ];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS);

    expect(result.outcome).toBe('cleared');
    expect(result.mobResults).toHaveLength(3);
    for (const mobResult of result.mobResults) {
      expect(mobResult.alive).toBe(false);
    }
  });

  it('respects the maxRounds limit', () => {
    // Very evenly matched — set maxRounds to 1 so it terminates
    const participant = makeParticipant({
      stats: makeStats({ damageMin: 0, damageMax: 0 }), // no damage
    });
    const mobs = [makeMob({ hp: 1000, maxHp: 1000 })];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS, 2);

    // Neither side can decisively win in 2 rounds with 0 player damage
    expect(result.roundsResolved).toBeLessThanOrEqual(2);
    // Mob is still alive since player does no damage
    expect(result.mobResults[0]!.alive).toBe(true);
    expect(result.outcome).toBe('defeated');
  });

  it('returns round logs for each resolved round', () => {
    const participant = makeParticipant({
      stats: makeStats({ damageMin: 1000, damageMax: 1000, accuracy: 1000 }),
    });
    const mobs = [makeMob({ hp: 1, maxHp: 1 })];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS);

    expect(result.rounds.length).toBe(result.roundsResolved);
  });

  it('returns XP contribution maps for mixed action scaling stats', () => {
    const fireBolt = { ...BASE_ACTION_DEFINITIONS.fire_bolt!, alwaysHits: true };
    const aimedShot = { ...BASE_ACTION_DEFINITIONS.aimed_shot!, alwaysHits: true };
    const participant = makeParticipant({
      stats: makeStats({ damageMin: 10, damageMax: 10, accuracy: 1000 }),
      template: [
        { actionId: fireBolt.id, sortOrder: 0 },
        { actionId: aimedShot.id, sortOrder: 1 },
      ],
      actionDefinitions: {
        ...BASE_ACTION_DEFINITIONS,
        [fireBolt.id]: fireBolt,
        [aimedShot.id]: aimedShot,
      },
      mana: 100,
      stamina: 100,
    });
    const mobs = [
      makeMob({
        hp: 100000,
        maxHp: 100000,
        stats: makeStats({ dodge: 0, defence: 0, magicDefence: 0, damageMin: 0, damageMax: 0 }),
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      }),
    ];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS, 2, 'ranged');

    expect(result.damageByScalingStat.magic).toBeGreaterThan(0);
    expect(result.damageByScalingStat.ranged).toBeGreaterThan(0);
    expect(result.resourceCostByScalingStat).toEqual({
      melee: 0,
      ranged: aimedShot.cost.stamina + aimedShot.cost.mana,
      magic: fireBolt.cost.stamina + fireBolt.cost.mana,
    });
  });

  it('includes player-applied effect tick damage in XP contribution maps', () => {
    const magicDot = {
      ...BASE_ACTION_DEFINITIONS.fire_bolt!,
      id: 'test_magic_dot',
      name: 'Test Magic Dot',
      alwaysHits: true,
      damageMultiplier: 0.1,
      effect: {
        name: 'Arcane Burn',
        stat: 'attack',
        modifier: 0,
        duration: 2,
        isDebuff: true,
        damagePerRound: 10,
        dotDamageType: 'magic' as const,
      },
    };
    const participant = makeParticipant({
      stats: makeStats({ damageMin: 0, damageMax: 0, accuracy: 1000 }),
      template: [{ actionId: magicDot.id, sortOrder: 0 }],
      actionDefinitions: { ...BASE_ACTION_DEFINITIONS, [magicDot.id]: magicDot },
      mana: 100,
    });
    const mobs = [
      makeMob({
        hp: 50,
        maxHp: 50,
        stats: makeStats({ dodge: 0, defence: 0, magicDefence: 0, damageMin: 0, damageMax: 0 }),
        actionTemplate: [{ actionId: 'boss_rest', targetMode: 'single_target' }],
      }),
    ];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS, 1, 'melee');
    const tickDamage = result.rounds[0]!.log.phases.effectTicks
      .filter((tick) => tick.targetType === 'mob')
      .reduce((total, tick) => total + tick.damage, 0);
    const directDamage = result.rounds[0]!.log.phases.playerAttacks
      .filter((entry): entry is PlayerAttackEntry => 'hit' in entry)
      .reduce((total, entry) => total + (entry.totalDamage ?? 0), 0);

    expect(tickDamage).toBeGreaterThan(0);
    expect(result.damageByScalingStat.magic).toBe(directDamage + tickDamage);
    expect(result.damageByScalingStat.melee).toBe(0);
    expect(result.damageByScalingStat.ranged).toBe(0);
  });

  it('returns empty potionsConsumed when no potions are used', () => {
    const participant = makeParticipant({
      stats: makeStats({ damageMin: 1000, damageMax: 1000, accuracy: 1000 }),
      availablePotions: [],
    });
    const mobs = [makeMob({ hp: 1, maxHp: 1 })];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS);

    expect(result.potionsConsumed).toHaveLength(0);
  });

  it('returns correct mobResults array with alive/dead status', () => {
    // Player kills mob 1 (low HP) but mob 2 survives (very high HP)
    // With splash cascade, killing mob1 may splash to mob2
    // To ensure deterministic result: give mob2 enough HP to survive
    const participant = makeParticipant({
      stats: makeStats({ damageMin: 50, damageMax: 50, accuracy: 1000 }),
    });
    const mobs = [
      makeMob({ id: 'encounter-mob-1', hp: 1, maxHp: 1 }),
      makeMob({ id: 'encounter-mob-2', hp: 100000, maxHp: 100000 }),
    ];

    const result = resolveEncounterRoomCombat(participant, mobs, ORIGINAL_GAME_NUMBERS, 5);

    expect(result.mobResults).toHaveLength(2);
    // At least one mob should be dead (mob1 has 1 hp)
    const deadMobs = result.mobResults.filter(m => !m.alive);
    expect(deadMobs.length).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// computeDefeatedMobXp
// ---------------------------------------------------------------------------

describe('computeDefeatedMobXp', () => {
  const makeSlot = (
    slot: number,
    mobTemplateId: string,
    overrides: Partial<EncounterMobSlot> = {},
  ): EncounterMobSlot => ({
    slot, mobTemplateId, role: 'trash', prefix: null, status: 'alive', room: 1, ...overrides,
  });

  it('returns 0 when no mobs defeated', () => {
    const defeated = new Set<string>();
    const slots = [makeSlot(0, 'mob-a')];
    const xpMap = { [makeEncounterMobId(0)]: 10 };
    expect(computeDefeatedMobXp(defeated, slots, xpMap)).toBe(0);
  });

  it('sums per-encounter-mob XP for defeated mobs only', () => {
    const defeated = new Set(['encounter-mob-0', 'encounter-mob-1']);
    const slots = [makeSlot(0, 'mob-a'), makeSlot(1, 'mob-b'), makeSlot(2, 'mob-a')];
    const xpMap = {
      [makeEncounterMobId(0)]: 10,
      [makeEncounterMobId(1)]: 20,
      [makeEncounterMobId(2)]: 30,
    };
    expect(computeDefeatedMobXp(defeated, slots, xpMap)).toBe(30);
  });

  it('uses pre-scaled per-mob XP without applying prefix a second time', () => {
    const defeated = new Set(['encounter-mob-0']);
    const slots = [makeSlot(0, 'mob-a', { prefix: 'tough' })];
    const xpMap = { [makeEncounterMobId(0)]: 13 };
    expect(computeDefeatedMobXp(defeated, slots, xpMap)).toBe(13);
  });

  it('returns 0 for missing encounter mob ID', () => {
    const defeated = new Set(['encounter-mob-0']);
    const slots = [makeSlot(0, 'unknown-mob')];
    const xpMap = {};
    expect(computeDefeatedMobXp(defeated, slots, xpMap)).toBe(0);
  });

  it('supports different XP values for the same template used with different roles', () => {
    const defeated = new Set(['encounter-mob-0', 'encounter-mob-1']);
    const slots = [
      makeSlot(0, 'mob-a', { role: 'trash' }),
      makeSlot(1, 'mob-a', { role: 'elite', prefix: 'gigantic' }),
    ];
    const xpMap = {
      [makeEncounterMobId(0)]: 15,
      [makeEncounterMobId(1)]: 42,
    };
    expect(computeDefeatedMobXp(defeated, slots, xpMap)).toBe(57);
  });
});

describe('countDefeatedPromotedEncounterRoles', () => {
  it('counts only defeated elite and mini-boss mobs', () => {
    const mobs: EncounterMobSlot[] = [
      makeEncounterSlot(1, { role: 'elite', status: 'defeated' }),
      makeEncounterSlot(2, { role: 'mini_boss', status: 'defeated' }),
      makeEncounterSlot(3, { role: 'mini_boss', status: 'defeated' }),
      makeEncounterSlot(4, { role: 'elite', status: 'alive' }),
      makeEncounterSlot(5, { role: 'mini_boss', status: 'decayed' }),
      makeEncounterSlot(6, { role: 'trash', status: 'defeated' }),
    ];

    expect(countDefeatedPromotedEncounterRoles(mobs)).toEqual({
      elite: 1,
      mini_boss: 2,
    });
  });
});

describe('accumulateEncounterSiteXpContribution', () => {
  function makeParticipantResult(overrides: Partial<RaidParticipantResult>): RaidParticipantResult {
    return {
      playerId: 'test-player',
      actionId: 'normal_attack',
      targetMobId: 'encounter-mob-1',
      wasExhausted: false,
      damageDealt: 0,
      healingDone: 0,
      damageTaken: 0,
      hpAfter: 100,
      staminaAfter: 100,
      manaAfter: 100,
      templateRoundAfter: 2,
      isDead: false,
      hit: true,
      isCritical: false,
      activeEffectsAfter: [],
      potionsConsumed: [],
      ...overrides,
    };
  }

  it('attributes explicit encounter-site action contributions by action scaling stat', () => {
    const contributions = createEncounterSiteXpContributions();
    const fireBolt = BASE_ACTION_DEFINITIONS.fire_bolt!;
    const aimedShot = BASE_ACTION_DEFINITIONS.aimed_shot!;

    accumulateEncounterSiteXpContribution(
      contributions,
      makeParticipantResult({ actionId: fireBolt.id, damageDealt: 30 }),
      BASE_ACTION_DEFINITIONS,
      'ranged',
    );
    accumulateEncounterSiteXpContribution(
      contributions,
      makeParticipantResult({ actionId: aimedShot.id, damageDealt: 5 }),
      BASE_ACTION_DEFINITIONS,
      'ranged',
    );

    expect(contributions.damageByScalingStat).toEqual({ melee: 0, ranged: 5, magic: 30 });
    expect(contributions.resourceCostByScalingStat).toEqual({
      melee: 0,
      ranged: aimedShot.cost.stamina + aimedShot.cost.mana,
      magic: fireBolt.cost.stamina + fireBolt.cost.mana,
    });
  });

  it('uses fallback skill for weapon-scaled encounter-site actions', () => {
    const contributions = createEncounterSiteXpContributions();
    const normalAttack = BASE_ACTION_DEFINITIONS.normal_attack!;

    accumulateEncounterSiteXpContribution(
      contributions,
      makeParticipantResult({ actionId: normalAttack.id, damageDealt: 12 }),
      BASE_ACTION_DEFINITIONS,
      'ranged',
    );

    expect(contributions.damageByScalingStat).toEqual({ melee: 0, ranged: 12, magic: 0 });
    expect(contributions.resourceCostByScalingStat).toEqual({
      melee: 0,
      ranged: normalAttack.cost.stamina + normalAttack.cost.mana,
      magic: 0,
    });
  });
});

describe('trackEncounterSiteKillProgress', () => {
  it('batches encounter-site kills by total count, family, and prefix', async () => {
    const playerId = 'test-player';
    progressMocks.trackProgress.mockImplementation(async (_playerId, type, amount, metadata) => [{
      questId: metadata?.prefix ? `${type}-${metadata.prefix}` : type,
      questName: type,
      current: amount,
      target: 10,
      completed: false,
    }]);

    const result = await trackEncounterSiteKillProgress(playerId, [
      makeEncounterSlot(1, { prefix: 'savage' }),
      makeEncounterSlot(2, { prefix: 'savage' }),
      makeEncounterSlot(3, { prefix: 'ancient' }),
      makeEncounterSlot(4, { prefix: null }),
    ]);

    expect(progressMocks.trackProgress).toHaveBeenCalledTimes(4);
    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_count', 4, undefined);
    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_family', 4, undefined);
    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_prefix', 2, { prefix: 'savage' });
    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_prefix', 1, { prefix: 'ancient' });
    expect(result.map(update => update.questId)).toEqual([
      'kill_count',
      'kill_family',
      'kill_prefix-savage',
      'kill_prefix-ancient',
    ]);
  });
});

/** The numbers are read before the action changes anything. */
function expectNumbersBeforeDecay() {
  expect(serviceMocks.getGameNumbers).toHaveBeenCalledTimes(1);
  expect(serviceMocks.getGameNumbers.mock.invocationCallOrder[0])
    .toBeLessThan(routeHelperMocks.applyEncounterSiteDecayAndPersist.mock.invocationCallOrder[0]!);
}

/** Trash begins with its strong attack, which is the last of its three moves. */
function beginWithTheStrongAttack() {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
  onTestFinished(() => random.mockRestore());
}

describe('autoResolveEncounterRoom', () => {
  it('tells what the monsters have announced for the first round', async () => {
    beginWithTheStrongAttack();
    mockAutoEncounterSite('test-player', 'site-1', [makeEncounterSlot(1)]);

    expect((await autoResolveEncounterRoom('test-player', 'site-1', 'Tester')).telegraphs).toEqual([
      expect.objectContaining({ mobId: makeEncounterMobId(1), actionLabel: 'Heavy Blow', damageType: 'physical' }),
    ]);
  });

  it('charges the shared price for each monster in the room', async () => {
    mockAutoEncounterSite('test-player', 'site-1', [makeEncounterSlot(1), makeEncounterSlot(2)]);

    await autoResolveEncounterRoom('test-player', 'site-1', 'Tester');

    expect(serviceMocks.spendPlayerTurnsTx).toHaveBeenCalledWith(databaseMocks.tx, 'test-player', 140);
    expect(databaseMocks.tx.activityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ turnsSpent: 140 }),
    });
    expectNumbersBeforeDecay();
  });

  it('tracks quest progress for newly defeated mobs when auto-clearing a room', async () => {
    const playerId = 'test-player';
    const siteId = 'site-1';
    const roomMobs = [makeEncounterSlot(1, { prefix: 'savage' })];
    const killCountProgress = [{ questId: 'weekly-kills', questName: 'Weekly Bounty', current: 1, target: 75, completed: false }];
    const familyProgress = [{ questId: 'goblin-kills', questName: 'Goblin Cleanup', current: 1, target: 5, completed: false }];
    const prefixProgress = [{ questId: 'prefix-kills', questName: 'Hunt the savage', current: 1, target: 2, completed: false }];

    progressMocks.trackProgress
      .mockResolvedValueOnce(killCountProgress)
      .mockResolvedValueOnce(familyProgress)
      .mockResolvedValueOnce(prefixProgress);
    mockAutoEncounterSite(playerId, siteId, roomMobs);

    const result = await autoResolveEncounterRoom(playerId, siteId, 'Tester');

    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_count', 1, undefined);
    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_family', 1, undefined);
    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_prefix', 1, { prefix: 'savage' });
    expect(combatOrchestrationMocks.splitAndGrantXp).toHaveBeenCalledWith(
      playerId,
      20,
      'melee',
      expect.any(Object),
      expect.any(Object),
      0,
    );
    expect(result.questProgress).toEqual([
      ...killCountProgress,
      ...familyProgress,
      ...prefixProgress,
    ]);
  });

  it('does not track quest progress for a stale auto room finalization with no newly defeated DB mobs', async () => {
    const playerId = 'test-player';
    const siteId = 'site-1';
    const staleRoomMobs = [makeEncounterSlot(1, { prefix: 'savage' })];
    const freshMobs = [makeEncounterSlot(1, { prefix: 'savage', status: 'defeated' })];
    mockAutoEncounterSite(playerId, siteId, staleRoomMobs, freshMobs);

    const result = await autoResolveEncounterRoom(playerId, siteId, 'Tester');

    expect(progressMocks.trackProgress).not.toHaveBeenCalled();
    expect(combatOrchestrationMocks.splitAndGrantXp).not.toHaveBeenCalled();
    expect(result.questProgress).toEqual([]);
  });

  it('costs and pays nothing when the room ends on another server first', async () => {
    const roomMobs = [makeEncounterSlot(1)];
    mockAutoEncounterSite('test-player', 'site-1', roomMobs);
    finishRoomElsewhere(roomMobs);

    await expectNothingPaid(autoResolveEncounterRoom('test-player', 'site-1', 'Tester'));
  });

  it('does not track quest progress when auto-resolve ends in player defeat', async () => {
    const playerId = 'test-player';
    const siteId = 'site-1';
    const roomMobs = [makeEncounterSlot(1, { prefix: 'savage' })];
    mockAutoEncounterSite(playerId, siteId, roomMobs);
    guardMocks.assertCanAct.mockResolvedValueOnce({ currentHp: 1, maxHp: 1 });
    combatOrchestrationMocks.preparePlayerForCombat.mockResolvedValueOnce(makeCombatPrep({
      attackLevel: 1,
      progression: makeProgression({ vitality: 0, strength: 0, dexterity: 0, intelligence: 0, luck: 0, evasion: 0 }),
      equipmentStats: makeEquipmentStats({ attack: 0, accuracy: 0 }),
    }));
    databaseMocks.prisma.mobTemplate.findMany.mockResolvedValueOnce([{
      id: 'goblin',
      name: 'Goblin',
      zoneId: 'zone-1',
      level: 1,
      hp: 100,
      accuracy: 1000,
      defence: 0,
      magicDefence: 0,
      evasion: 0,
      damageMin: 100,
      damageMax: 100,
      damageType: 'physical',
      xpReward: 20,
      encounterWeight: 1,
      spellPattern: [],
    }]);

    const result = await autoResolveEncounterRoom(playerId, siteId, 'Tester');

    expect(result.outcome).toBe('defeated');
    expect(progressMocks.trackProgress).not.toHaveBeenCalled();
    expect(combatOrchestrationMocks.splitAndGrantXp).not.toHaveBeenCalled();
    expect(result.questProgress).toEqual([]);
  });

  it('stores auto-resolved site chest overflow as pending loot', async () => {
    const playerId = 'test-player';
    const siteId = 'site-1';
    const overflow = [{
      templateId: 'goblin-crown',
      templateName: "Goblin King's Crown",
      rarity: 'common',
      quantity: 1,
      bonusStats: null,
      currentDurability: 120,
      maxDurability: 120,
    }];
    mockAutoEncounterSite(playerId, siteId, [makeEncounterSlot(1)]);
    serviceMocks.grantEncounterSiteChestRewardsTx.mockResolvedValueOnce({
      chestRarity: 'common',
      materialRolls: 0,
      loot: [],
      recipeUnlocked: null,
      overflow,
      slotsConsumed: 0,
      newItemIds: [],
      updatedItemIds: [],
    });

    const result = await autoResolveEncounterRoom(playerId, siteId, 'Tester');

    expect(serviceMocks.storePendingLoot).toHaveBeenCalledWith(playerId, overflow);
    expect(result.pendingLootSessionId).toBe('pending-session-1');
  });

  describe('with a fight that is still open', () => {
    it.each([[false, 1], [true, 0]])('plays the rest of it at its own price (by hand: %s)', async (byHand, autoResolvedBonusRooms) => {
      leaveOpen(makeSiteFight({ mobs: [makeBurningMob()], round: 1, rounds: [ROUND], byHand }));

      const result = await autoResolveEncounterRoom('test-player', 'site-1', 'Tester');

      expect(result).toMatchObject({ outcome: 'site_cleared', byHand, rounds: [ROUND, { roundNumber: 2 }] });
      expect(redisMock.del).toHaveBeenCalledExactlyOnceWith('encounter-combat:test-player:site-1');
      expect(serviceMocks.spendPlayerTurnsTx).toHaveBeenCalledExactlyOnceWith(databaseMocks.tx, 'test-player', 130);
      expect(serviceMocks.grantEncounterSiteChestRewardsTx)
        .toHaveBeenCalledWith(databaseMocks.tx, expect.objectContaining({ autoResolvedBonusRooms }));
    });

    it('begins the room again while Redis is away', async () => {
      leaveOpen(makeSiteFight({ round: 1, rounds: [ROUND], byHand: true }));
      redisMock.get.mockRejectedValue(new Error('ERR monthly request limit exceeded'));

      const { rounds, ...result } = await autoResolveEncounterRoom('test-player', 'site-1', 'Tester');

      expect(result).toMatchObject({ outcome: 'site_cleared', byHand: false });
      expect(rounds).not.toContainEqual(ROUND);
    });
  });
});

describe('startManualEncounterRoom', () => {
  const start = async () => {
    const result = await startManualEncounterRoom('test-player', 'site-1', 'Tester');
    return 'view' in result ? result.view : expect.fail('The site has ended');
  };

  it('tells what the monsters have announced for the first round', async () => {
    beginWithTheStrongAttack();
    mockAutoEncounterSite('test-player', 'site-1', [makeEncounterSlot(1)]);

    expect((await start()).telegraphs).toEqual([
      expect.objectContaining({ mobId: makeEncounterMobId(1), actionLabel: 'Heavy Blow', expectedDamage: expect.any(Number) }),
    ]);
  });

  it('keeps the shared price for each monster in the session', async () => {
    mockAutoEncounterSite('test-player', 'site-1', [makeEncounterSlot(1), makeEncounterSlot(2)]);

    await start();

    expect(redisMock.set).toHaveBeenCalledExactlyOnceWith('encounter-combat:test-player:site-1', expect.any(String), 'EX', expect.any(Number));
    expect(readSavedFight()).toMatchObject({ fightId: expect.stringMatching(/^[\da-f-]{36}$/), turnCost: 140 });
    expectNumbersBeforeDecay();
  });

  it('shows the next move of the template, and the potions, which need no step in it', async () => {
    mockAutoEncounterSite('test-player', 'site-1', [makeEncounterSlot(1)]);
    const potion = { potionType: 'hp', templateId: 'potion', value: 20 };
    potionMocks.buildPotionPool.mockResolvedValue([potion, potion]);

    expect(await start()).toMatchObject({
      byHand: false,
      nextAction: { actionId: 'normal_attack', intendedActionId: 'normal_attack' },
      potions: { hp: 2 },
    });
  });

  it('ends a site whose monsters are all gone', async () => {
    mockAutoEncounterSite('test-player', 'site-1', [makeEncounterSlot(1, { status: 'decayed' })]);

    expect(await startManualEncounterRoom('test-player', 'site-1', 'Tester')).toMatchObject({
      end: { outcome: 'site_cleared', completionRewards: { chestRarity: 'common' }, pendingLootSessionId: null },
    });
    expect(redisMock.set).not.toHaveBeenCalled();
    expect(serviceMocks.spendPlayerTurnsTx).not.toHaveBeenCalled();
  });

  it('fails when Redis cannot persist the manual combat session', async () => {
    const playerId = 'test-player';
    const siteId = 'site-1';
    mockAutoEncounterSite(playerId, siteId, [makeEncounterSlot(1)]);
    redisMock.set.mockRejectedValueOnce(new Error('ERR monthly request limit exceeded'));

    let thrown: unknown;
    try {
      await startManualEncounterRoom(playerId, siteId, 'Tester');
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe('Combat session storage is unavailable. Try again shortly.');
    expect(isManualCombatSessionPersistenceError(thrown)).toBe(true);
  });

  describe('with a fight that is still open', () => {
    const openFight = makeSiteFight({
      mobs: [makeIdleMob({ hp: 0 }), makeIdleMob({ id: makeEncounterMobId(2), hp: 7 })],
      round: 4,
      rounds: [ROUND],
    });

    it('resumes it in the same room, without those that have fallen', async () => {
      leaveOpen(openFight);

      const view = await start();

      expect(view).toMatchObject({ currentRoom: 1, roundNumber: 4, roundLogs: [ROUND.log], byHand: false, nextAction: { actionId: 'defend' } });
      expect(view.mobs).toEqual([expect.objectContaining({ mobId: makeEncounterMobId(2), hp: 7, activeEffects: [] })]);
      expect(redisMock.del).not.toHaveBeenCalled();
      expect(redisMock.set).not.toHaveBeenCalled();
    });

    it('tells what the monsters have announced for the next round', async () => {
      const [rest] = makeIdleMob().actionTemplate;
      const strongAttack = { actionId: 'trash_heavy_blow', targetMode: 'single_target', isTelegraphed: true } as const;
      leaveOpen({ ...openFight, mobs: [makeIdleMob({ actionTemplate: [...Array(4).fill(rest), strongAttack] })] });

      expect((await start()).telegraphs).toEqual([expect.objectContaining({ actionId: 'trash_heavy_blow' })]);
    });

    it('resumes it at a site that is gone, whose last round then refuses it', async () => {
      leaveOpen(openFight);
      databaseMocks.prisma.encounterSite.findFirst.mockResolvedValue(null);

      expect(await start()).toMatchObject({ currentRoom: 1, roundNumber: 4 });
    });

    it('begins the next room if its own was cleared elsewhere', async () => {
      leaveOpen(openFight, [makeEncounterSlot(1, { status: 'defeated' }), makeEncounterSlot(2, { room: 2 })]);
      databaseMocks.prisma.encounterSite.findFirst.mockResolvedValue({
        ...await databaseMocks.prisma.encounterSite.findFirst(),
        currentRoom: 2,
      });

      expect(await start()).toMatchObject({ currentRoom: 2, roundNumber: 0 });
      expect(redisMock.del).toHaveBeenCalledExactlyOnceWith('encounter-combat:test-player:site-1');
      expect(readSavedFight()).toMatchObject({ currentRoom: 2, round: 0 });
    });

    it('begins the room again if the fight is from before players could pick their moves', async () => {
      leaveOpen(openFight);
      redisMock.get.mockResolvedValue(JSON.stringify({ currentRoom: 1, roundNumber: 4, roundLogs: [ROUND.log] }));

      expect(await start()).toMatchObject({ currentRoom: 1, roundNumber: 0, roundLogs: [] });
    });
  });
});

describe('resolveManualEncounterRound', () => {
  const playerId = 'test-player';
  const siteId = 'site-1';

  /** Plays one round of a fight, and its end if that was the last one. */
  function playRound(fight: SiteFight, choice: RoundChoice = {}, siteMobs?: EncounterMobSlot[]) {
    leaveOpen(fight, siteMobs);
    return resolveManualEncounterRound(playerId, siteId, choice);
  }

  const playLastRound = () => playRound(makeSiteFight({ mobs: [makeBurningMob()] }));

  it('fails when Redis cannot read the manual combat session', async () => {
    redisMock.get.mockRejectedValueOnce(new Error('ERR monthly request limit exceeded'));

    let thrown: unknown;
    try {
      await resolveManualEncounterRound(playerId, siteId, {});
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).message).toBe('Combat session storage is unavailable. Try again shortly.');
    expect(isManualCombatSessionPersistenceError(thrown)).toBe(false);
    expect(databaseMocks.prisma.player.update).not.toHaveBeenCalled();
  });

  it('frees the player if there is no fight', async () => {
    databaseMocks.prisma.player.update.mockResolvedValue({});

    await expect(resolveManualEncounterRound(playerId, siteId, {})).rejects.toMatchObject({ statusCode: 400, code: 'NO_COMBAT_SESSION' });
    expect(databaseMocks.prisma.player.update).toHaveBeenCalledWith({ where: { id: playerId }, data: { activeEncounterSiteId: null } });
  });

  it.each([
    ['', () => Promise.resolve(1)],
    [' after another request has deleted it', () => Promise.resolve(0)],
    [' without Redis', () => Promise.reject(new Error('ERR monthly request limit exceeded'))],
  ])('charges the price that the room had at its start and logs the fight under its own id%s', async (_name, del) => {
    redisMock.del.mockImplementation(del);

    await playLastRound();

    expect(serviceMocks.spendPlayerTurnsTx).toHaveBeenCalledWith(databaseMocks.tx, 'test-player', 130);
    expect(databaseMocks.tx.activityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ id: 'fight-1', turnsSpent: 130 }),
    });
  });

  it('refuses the end of a fight that another request has saved already', async () => {
    databaseMocks.tx.activityLog.create.mockRejectedValue({ code: 'P2002' });

    await expect(playLastRound()).rejects.toMatchObject({ statusCode: 409, code: 'ENCOUNTER_SITE_UNAVAILABLE' });
    expect(serviceMocks.setAllResources).not.toHaveBeenCalled();
  });

  it.each([
    ['of the log', databaseMocks.tx.activityLog.create, new Error('no connection')],
    ['of the chest, although it looks the same', serviceMocks.grantEncounterSiteChestRewardsTx, { code: 'P2002' }],
  ])('keeps every other error at the end of a fight: %s', async (_name, step, error) => {
    step.mockRejectedValue(error);

    await expect(playLastRound()).rejects.toBe(error);
  });

  it('does not bring back a fight that another request has ended', async () => {
    redisMock.set.mockResolvedValue(null);

    await expect(playRound(makeSiteFight())).rejects.toMatchObject({ statusCode: 400, code: 'NO_COMBAT_SESSION' });
    expect(redisMock.set).toHaveBeenCalledExactlyOnceWith('encounter-combat:test-player:site-1', expect.any(String), 'EX', expect.any(Number), 'XX');
  });

  it('tracks quest progress for the mob killed when clearing a manual room', async () => {
    const killCountProgress = [{ questId: 'weekly-kills', questName: 'Weekly Bounty', current: 1, target: 75, completed: false }];
    const prefixProgress = [{ questId: 'prefix-kills', questName: 'Hunt the savage', current: 1, target: 2, completed: false }];

    progressMocks.trackProgress
      .mockResolvedValueOnce(killCountProgress)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(prefixProgress);

    const result = await playRound(makeSiteFight({
      mobs: [makeBurningMob()],
      roomMobSlots: [makeEncounterSlot(1, { prefix: 'savage' })],
    }));

    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_count', 1, undefined);
    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_family', 1, undefined);
    expect(progressMocks.trackProgress).toHaveBeenCalledWith(playerId, 'kill_prefix', 1, { prefix: 'savage' });
    expect(result.end?.questProgress).toEqual([
      ...killCountProgress,
      ...prefixProgress,
    ]);
  });

  it('costs and pays nothing when the room ends on another server first', async () => {
    const fight = makeSiteFight({ mobs: [makeBurningMob()], totalRooms: 2 });
    leaveOpen(fight);
    finishRoomElsewhere(fight.roomMobSlots);

    await expectNothingPaid(resolveManualEncounterRound(playerId, siteId, {}));
  });

  it('only saves the fight while it goes on', async () => {
    const result = await playRound(makeSiteFight());

    expect(result).toMatchObject({ round: { roundNumber: 1 }, byHand: false, next: { nextAction: { actionId: 'defend' }, potions: {} } });
    expect(result.end).toBeUndefined();
    expect(readSavedFight()).toMatchObject({ round: 1, rounds: [{ roundNumber: 1 }] });
    expect(progressMocks.trackProgress).not.toHaveBeenCalled();
    expect(databaseMocks.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('stores manual site chest overflow as pending loot', async () => {
    const overflow = [{
      templateId: 'goblin-crown',
      templateName: "Goblin King's Crown",
      rarity: 'common',
      quantity: 1,
      bonusStats: null,
      currentDurability: 120,
      maxDurability: 120,
    }];
    serviceMocks.grantEncounterSiteChestRewardsTx.mockResolvedValueOnce({
      chestRarity: 'common',
      materialRolls: 0,
      loot: [],
      recipeUnlocked: null,
      overflow,
      slotsConsumed: 0,
      newItemIds: [],
      updatedItemIds: [],
    });

    const result = await playLastRound();

    expect(serviceMocks.storePendingLoot).toHaveBeenCalledWith(playerId, overflow);
    expect(result.end).toMatchObject({ outcome: 'site_cleared', pendingLootSessionId: 'pending-session-1' });
  });

  it('includes current-round player effect tick damage when granting room XP', async () => {
    const result = await playRound(
      makeSiteFight({ mobs: [makeBurningMob()], totalRooms: 2 }),
      {},
      [makeEncounterSlot(1), makeEncounterSlot(2, { room: 2 })],
    );

    expect(result.end).toMatchObject({ outcome: 'cleared', completionRewards: null });
    expect(databaseMocks.tx.encounterSite.update).toHaveBeenCalledWith({
      where: { id: siteId },
      data: {
        mobs: [makeEncounterSlot(1, { status: 'defeated' }), makeEncounterSlot(2, { room: 2 })],
        currentRoom: 2,
        roomStrategy: [{ room: 1, mode: 'auto', bonusEligible: true }],
      },
    });
    expect(combatOrchestrationMocks.splitAndGrantXp).toHaveBeenCalledWith(
      playerId,
      20,
      'melee',
      { melee: 0, ranged: 0, magic: 10 },
      { melee: 0, ranged: 0, magic: 0 },
      0,
    );
  });

  describe('with a decision of the player', () => {
    /** Plays the last round of a room, and tells how the site and the log remember this room. */
    async function playLastRoundOf(fight: Partial<SiteFight>, choice?: RoundChoice) {
      const { byHand } = await playRound(
        makeSiteFight({ mobs: [makeBurningMob()], ...fight }),
        choice,
        [makeEncounterSlot(1), makeEncounterSlot(2, { room: 2 })],
      );
      const [{ data: { roomStrategy } }] = databaseMocks.tx.encounterSite.update.mock.calls[0]!;
      const [{ data: { result } }] = databaseMocks.tx.activityLog.create.mock.calls[0]!;
      return { byHand, roomStrategy, mode: result.mode };
    }

    const BY_TEMPLATE = { byHand: false, mode: 'auto', roomStrategy: [{ room: 1, mode: 'auto', bonusEligible: true }] };
    const BY_HAND = { byHand: true, mode: 'manual', roomStrategy: [{ room: 1, mode: 'manual', bonusEligible: false }] };

    it.each<[string, Partial<SiteFight>, RoundChoice, object]>([
      ['no decision at all', { round: 3 }, {}, BY_TEMPLATE],
      ['a move', {}, { action: 'light_attack' }, BY_HAND],
      ['the move that the template would have made', {}, { action: 'defend' }, BY_HAND],
      ['a target', {}, { targetMobSlot: 1 }, BY_HAND],
      ['a decision in an earlier round', { round: 3, byHand: true }, {}, BY_HAND],
    ])('pays the bonus only if the template has won the room alone: %s', async (_name, fight, choice, expected) => {
      expect(await playLastRoundOf(fight, choice)).toEqual(expected);
    });

    it.each([[0, BY_TEMPLATE], [1, BY_HAND]])('takes another template after %s rounds', async (round, expected) => {
      combatOrchestrationMocks.fetchFreshTemplateData.mockResolvedValue({
        playerTemplate: [{ actionId: 'light_attack', sortOrder: 0 }],
        actionDefinitions: BASE_ACTION_DEFINITIONS,
      });

      expect(await playLastRoundOf({ round })).toEqual(expected);
    });

    it('takes a template that was saved again without a change for the same one', async () => {
      const savedAs = (id: string) => [{ ...DEFEND, id }];
      const { participant } = makeSiteFight();
      combatOrchestrationMocks.fetchFreshTemplateData.mockResolvedValue({
        playerTemplate: savedAs('new'),
        actionDefinitions: BASE_ACTION_DEFINITIONS,
      });

      expect(await playLastRoundOf({ round: 1, participant: { ...participant, template: savedAs('old') } })).toEqual(BY_TEMPLATE);
    });

    it('plays the chosen move at the chosen target, and the template from the next round on', async () => {
      const mobs = [makeIdleMob({ hp: 1000 }), makeIdleMob({ id: makeEncounterMobId(2), hp: 1000 })];

      const { round } = await playRound(makeSiteFight({ mobs }), { action: 'light_attack', targetMobSlot: 2 });

      expect(round.log.phases.playerAttacks).toMatchObject([{ actionId: 'light_attack', targetMobId: makeEncounterMobId(2) }]);
      expect(readSavedFight().participant).toMatchObject({ template: [DEFEND], targetMobId: null });
    });

    it.each(['meteor_strike', 'toString'])('refuses a move that the player does not know: %s', async (action) => {
      const { [action]: _unknown, ...actionDefinitions } = BASE_ACTION_DEFINITIONS;
      combatOrchestrationMocks.fetchFreshTemplateData.mockResolvedValue({ playerTemplate: [DEFEND], actionDefinitions });

      await expect(playRound(makeSiteFight(), { action })).rejects.toMatchObject({ statusCode: 400, code: 'UNKNOWN_ACTION' });
      expect(redisMock.set).not.toHaveBeenCalled();
    });
  });

  describe('that the player loses', () => {
    it('leaves those down who have fallen, and pays nothing', async () => {
      const fight = makeSiteFight({ mobs: [makeBurningMob(), makeIdleMob({ id: makeEncounterMobId(2), hp: 1000 })] });
      fight.participant.activeEffects = [makeBurn(1000)];

      const { end } = await playRound(fight);

      expect(end).toMatchObject({ outcome: 'defeated', completionRewards: null, xpGrants: [], questProgress: [] });
      expect(databaseMocks.tx.encounterSite.update).toHaveBeenCalledWith({
        where: { id: siteId },
        data: { mobs: [makeEncounterSlot(1, { status: 'defeated' }), makeEncounterSlot(2)], currentRoom: 1 },
      });
      expect(serviceMocks.spendPlayerTurnsTx).toHaveBeenCalledWith(databaseMocks.tx, playerId, 130);
      expect(guardMocks.handleCombatDefeat).toHaveBeenCalledWith(playerId, expect.objectContaining({ maxHp: 100 }));
      expect(progressMocks.trackProgress).not.toHaveBeenCalled();
      expect(combatOrchestrationMocks.splitAndGrantXp).not.toHaveBeenCalled();
    });

    it('because the monsters are still there after 100 rounds', async () => {
      expect((await playRound(makeSiteFight({ round: 98 }))).end).toBeUndefined();
      expect((await playRound(makeSiteFight({ round: 99 }))).end).toMatchObject({ outcome: 'defeated' });
    });
  });
});
