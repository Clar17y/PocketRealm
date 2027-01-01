import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./turnBankService', () => ({
  spendPlayerTurnsTx: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./guildService', () => ({
  addGuildLog: vi.fn().mockResolvedValue(undefined),
  getPlayerGuildId: vi.fn().mockResolvedValue(null),
  isActiveWithinWindow: vi.fn().mockReturnValue(true),
}));
vi.mock('./guildUpgradeService', () => ({
  getPlayerGuildModifiers: vi.fn().mockResolvedValue({
    combatDamage: 0,
    defenseBoost: 0,
    xpBoost: 0,
    gatheringYield: 0,
    craftingCrit: 0,
    treasuryTax: 0,
  }),
}));
vi.mock('./resourceService', () => ({
  getResourceState: vi.fn().mockResolvedValue({
    stamina: { current: 80, max: 100, regenPerSecond: 0.1, regenPerRound: 5 },
    mana: { current: 50, max: 60, regenPerSecond: 0.1, regenPerRound: 3 },
  }),
}));
vi.mock('./skillPointService', () => ({
  getSkillPoints: vi.fn().mockResolvedValue({
    totalPoints: 0,
    allocatedPoints: 0,
    availablePoints: 0,
    allocations: [],
    unlockedActions: [],
  }),
}));
vi.mock('./potionService', () => ({
  templateHasPotionActions: vi.fn().mockReturnValue(false),
  buildPotionPool: vi.fn().mockResolvedValue([]),
  deductConsumedPotions: vi.fn(),
}));
vi.mock('./hpService', () => ({
  getHpState: vi.fn().mockResolvedValue({ currentHp: 100, maxHp: 100, isRecovering: false }),
}));
vi.mock('./lootService', () => ({
  rollAndGrantLoot: vi.fn().mockResolvedValue([]),
  enrichLootWithNames: vi.fn().mockResolvedValue([]),
}));
vi.mock('./equipmentService', () => ({
  getEquipmentStats: vi.fn().mockResolvedValue({
    attack: 10, rangedPower: 0, magicPower: 0, armor: 10,
    magicDefence: 5, health: 50, dodge: 5, accuracy: 5,
    luck: 0, critChance: 0.05, critDamage: 1.5, speed: 5,
  }),
  getWornSetIds: vi.fn().mockResolvedValue([]),
}));
vi.mock('./expeditionCombatCache', () => ({
  snapshotCombatData: vi.fn(),
  getCombatSnapshot: vi.fn().mockResolvedValue(null),
  clearRoomSnapshots: vi.fn(),
}));
vi.mock('./attributesService', async (importOriginal) => ({
  ...await importOriginal<typeof import('./attributesService')>(),
  getPlayerProgressionState: vi.fn().mockResolvedValue({
    characterLevel: 15,
    attributes: { vitality: 5, strength: 5, dexterity: 5, intelligence: 5, luck: 5, evasion: 5 },
  }),
}));
vi.mock('./combatStatsService', () => ({
  getSkillLevel: vi.fn().mockResolvedValue(10),
  getMainHandAttackSkill: vi.fn().mockResolvedValue('melee'),
  buildPerActionScaling: vi.fn().mockResolvedValue({}),
}));
vi.mock('./combatTemplateService', () => ({
  getActiveTemplate: vi.fn().mockResolvedValue([{ id: 'slot-0', sortOrder: 0, actionId: 'normal_attack' }]),
}));
vi.mock('./playerNotifier', () => ({
  notifyPlayer: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./roundTimerRegistry', () => ({
  roundTimerRegistry: {
    schedule: vi.fn(),
    cancel: vi.fn(),
    rehydrate: vi.fn(),
    clearAll: vi.fn(),
    size: vi.fn().mockReturnValue(0),
    keys: vi.fn().mockReturnValue([]),
  },
}));
vi.mock('../socket', () => ({
  getIo: vi.fn(() => null),
}));
vi.mock('./gameNumbersService', async () => {
  const { ORIGINAL_GAME_NUMBERS } = await vi.importActual<typeof import('@pocketrealm/shared')>('@pocketrealm/shared');
  return { getGameNumbers: vi.fn().mockResolvedValue(ORIGINAL_GAME_NUMBERS) };
});
vi.mock('./staticDataCacheService', () => ({
  getCachedExpeditionMobTemplates: vi.fn().mockResolvedValue([]),
}));
vi.mock('@pocketrealm/game-engine', async () => {
  const actual = await vi.importActual<typeof import('@pocketrealm/game-engine')>('@pocketrealm/game-engine');
  return {
    ...actual,
    generateExpeditionRooms: vi.fn().mockReturnValue([
      { roomIndex: 0, roomType: 'trash', mobs: [{ id: 'mob-0-0', mobTemplateId: 'tmpl-1', hp: 100, maxHp: 100 }] },
      { roomIndex: 1, roomType: 'elite', mobs: [{ id: 'mob-1-0', mobTemplateId: 'tmpl-1', hp: 200, maxHp: 200 }] },
      { roomIndex: 2, roomType: 'final_boss', mobs: [{ id: 'mob-2-0', mobTemplateId: 'tmpl-1', hp: 500, maxHp: 500 }] },
    ]),
    resolveRaidRound: vi.fn().mockReturnValue({
      mobsAfter: [{ id: 'mob-0-0', hp: 50, maxHp: 100, activeEffects: [] }],
      participantResults: [{
        playerId: 'player-1',
        actionId: 'normal_attack',
        targetMobId: 'mob-0-0',
        wasExhausted: false,
        damageDealt: 50,
        healingDone: 0,
        damageTaken: 10,
        hpAfter: 90,
        staminaAfter: 75,
        manaAfter: 48,
        templateRoundAfter: 2,
        isDead: false,
        hit: true,
        isCritical: false,
        activeEffectsAfter: [],
        potionsConsumed: [],
      }],
      mobActionResults: [{
        mobId: 'mob-0-0',
        actionId: 'boss_physical_attack',
        targetMode: 'single_target',
        targetPlayerIds: ['player-1'],
        damageDealt: 10,
        healingDone: 0,
      }],
      threatTableAfter: [{ playerId: 'player-1', threat: 50, tauntRoundsRemaining: 0 }],
      roomCleared: false,
      allPlayersDead: false,
    }),
  };
});

import { EXPEDITION_THEMES } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { ORIGINAL_GAME_NUMBERS } from '@pocketrealm/shared';
import { mockPrisma } from '../__test__/setup';
import {
  launchExpedition,
  signUpForExpedition,
  forceStartExpedition,
  getActiveExpedition,
  getExpeditionStatus,
  checkAndResolveExpeditionRounds,
  resolveExpeditionRound,
  autoResolveRoom,
  abandonExpedition,
  handleRoomCleared,
  handleWipe,
  completeExpedition,
  recoverFromKO,
} from './expeditionService';
import { resolveDueExpeditionStep } from './expeditionRoundService';
import { spendPlayerTurnsTx } from './turnBankService';
import { getWornSetIds } from './equipmentService';
import { clearRoomSnapshots, getCombatSnapshot, snapshotCombatData } from './expeditionCombatCache';
import { getGameNumbers } from './gameNumbersService';
import { addGuildLog } from './guildService';
import { getHpState } from './hpService';
import { rollAndGrantLoot } from './lootService';
import { notifyPlayer } from './playerNotifier';
import { deductConsumedPotions } from './potionService';
import { getCachedExpeditionMobTemplates } from './staticDataCacheService';
import { generateExpeditionRooms, resolveRaidRound } from '@pocketrealm/game-engine';
import { roundTimerRegistry } from './roundTimerRegistry';
import { getIo } from '../socket';

const GUILD_ID = 'guild-1';
const PLAYER_ID = 'player-1';
const EXPEDITION_ID = 'exp-1';
const SEASON_ID = 'season-1';

const makeGuildRow = (overrides: Record<string, unknown> = {}) => ({
  id: GUILD_ID,
  seasonId: null,
  name: 'Test Guild',
  tag: 'TG',
  description: null,
  leaderId: PLAYER_ID,
  level: 10,
  xp: 0n,
  memberCount: 5,
  recruitmentMode: 'open',
  minLevelRequirement: 1,
  taxRate: 0,
  specialization: null,
  renown: 0,
  seasonalRenown: 0,
  treasuryTurns: 1_000_000,
  createdAt: new Date(),
  _count: { members: 5 },
  ...overrides,
});

const makeMembershipRow = (overrides: Record<string, unknown> = {}) => ({
  playerId: PLAYER_ID,
  guildId: GUILD_ID,
  role: 'officer',
  joinedAt: new Date(),
  totalTurnsContributed: 0,
  weeklyTurnsContributed: 0,
  lastActiveAt: new Date(),
  guild: makeGuildRow(),
  ...overrides,
});

const makeExpeditionRow = (overrides: Record<string, unknown> = {}) => ({
  id: EXPEDITION_ID,
  guildId: GUILD_ID,
  guild: { seasonId: null },
  tier: 1,
  status: 'recruiting',
  currentRoom: 0,
  totalRooms: 3,
  roomDefinitions: [
    { roomIndex: 0, roomType: 'trash', mobs: [{ id: 'mob-0-0', mobTemplateId: 'tmpl-1', hp: 100, maxHp: 100 }] },
    { roomIndex: 1, roomType: 'elite', mobs: [{ id: 'mob-1-0', mobTemplateId: 'tmpl-1', hp: 200, maxHp: 200 }] },
    { roomIndex: 2, roomType: 'final_boss', mobs: [{ id: 'mob-2-0', mobTemplateId: 'tmpl-1', hp: 500, maxHp: 500 }] },
  ],
  roomStartSnapshot: null,
  roundNumber: 0,
  roundSummaries: null,
  nextRoundAt: new Date(Date.now() + 600_000),
  startedAt: new Date(),
  completedAt: null,
  launchedBy: PLAYER_ID,
  wipeCount: 0,
  themeId: 'spider_nest',
  _count: { members: 0 },
  ...overrides,
});

/** What a request knows about the expedition: its first attempt, before the first round of the first room. */
const seen = (overrides: { wipeCount?: number; currentRoom?: number; roundNumber?: number } = {}) => ({
  id: EXPEDITION_ID,
  wipeCount: 0,
  currentRoom: 0,
  roundNumber: 0,
  ...overrides,
});

/** The same rooms after the last mob of the first one has fallen. */
const clearFirstRoom = <Room extends { mobs: { hp: number }[] }>([firstRoom, ...nextRooms]: Room[]) => [
  { ...firstRoom, mobs: firstRoom.mobs.map((mob) => ({ ...mob, hp: 0 })) },
  ...nextRooms,
];

/** The raid mobs of the permanent realm have 1234 hp, those of the season 4321. */
const makeRaidMobTemplates = () => EXPEDITION_THEMES
  .flatMap((theme) => [theme.miniBoss, theme.regularAdd, theme.casterAdd])
  .flatMap(({ name }) => [{ seasonId: null, hp: 1234 }, { seasonId: SEASON_ID, hp: 4321 }].map((row) => ({
    id: `${row.seasonId}-${name}`,
    name,
    level: 10,
    accuracy: 15,
    defence: 8,
    magicDefence: 5,
    evasion: 3,
    damageMin: 5,
    damageMax: 10,
    damageType: 'physical',
    ...row,
  }))) as unknown as Awaited<ReturnType<typeof getCachedExpeditionMobTemplates>>;

const makeMemberRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'mem-1',
  expeditionId: EXPEDITION_ID,
  playerId: PLAYER_ID,
  currentHp: 100,
  currentStamina: 80,
  currentMana: 50,
  maxHp: 125,
  maxStamina: 100,
  maxMana: 60,
  templateRound: 1,
  activeEffects: [],
  threatValue: 0,
  isKnockedOut: false,
  totalDamage: 0n,
  totalHealing: 0n,
  roomDamage: 0n,
  roomHealing: 0n,
  signedUpAt: new Date(),
  player: { username: 'TestPlayer' },
  ...overrides,
});

const clearRoomInNextRound = () => {
  const round = resolveRaidRound({} as Parameters<typeof resolveRaidRound>[0]);
  vi.mocked(resolveRaidRound).mockReturnValueOnce({ ...round, mobsAfter: [], roomCleared: true });
};

describe('expeditionService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Nobody else is faster
    mockPrisma.guild.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 1 });
  });

  // =========================================================================
  // launchExpedition
  // =========================================================================

  describe('launchExpedition', () => {
    it('creates expedition with recruiting status and deducts treasury', async () => {
      mockPrisma.guildMember.findUnique.mockResolvedValue(makeMembershipRow());
      mockPrisma.guildMember.findMany.mockResolvedValue([{ playerId: PLAYER_ID }]);
      mockPrisma.guildExpedition.findFirst.mockResolvedValue(null); // no active, no 24h
      mockPrisma.expeditionCooldown.findUnique.mockResolvedValue(null); // no player cooldown
      mockPrisma.guildExpedition.create.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildLog.create.mockResolvedValue({});

      const result = await launchExpedition(PLAYER_ID, 1);

      expect(result.status).toBe('recruiting');
      expect(result.tier).toBe(1);
      expect(result.guildId).toBe(GUILD_ID);
      expect(result.launchedBy).toBe(PLAYER_ID);
      // Treasury deduction
      expect(mockPrisma.guild.updateMany).toHaveBeenCalledWith({
        where: { id: GUILD_ID, treasuryTurns: { gte: 50_000 } },
        data: { treasuryTurns: { decrement: 50_000 } },
      });
    });

    it('rejects when somebody else has just spent the treasury', async () => {
      mockPrisma.guildMember.findUnique.mockResolvedValue(makeMembershipRow());
      mockPrisma.guildExpedition.findFirst.mockResolvedValue(null);
      mockPrisma.expeditionCooldown.findUnique.mockResolvedValue(null);
      mockPrisma.guild.updateMany.mockResolvedValue({ count: 0 });

      await expect(launchExpedition(PLAYER_ID, 1)).rejects.toThrow('Insufficient guild treasury');
      expect(mockPrisma.guildExpedition.create).not.toHaveBeenCalled();
    });

    it.each([
      ['another officer has just launched one', 'recruiting', 'Guild already has an active expedition'],
      ['the last one has just ended', 'completed', 'Cooldown between expeditions has not expired'],
    ])('rejects when %s', async (_what, status, message) => {
      mockPrisma.guildMember.findUnique.mockResolvedValue(makeMembershipRow());
      mockPrisma.guildExpedition.findFirst.mockImplementation(
        async ({ where }: { where: { status: { in: string[] } } }) => (
          // Seen only after this launch holds the guild
          mockPrisma.guild.updateMany.mock.calls.length > 0 && where.status.in.includes(status)
            ? makeExpeditionRow({ status })
            : null
        ),
      );
      mockPrisma.expeditionCooldown.findUnique.mockResolvedValue(null);

      await expect(launchExpedition(PLAYER_ID, 1)).rejects.toThrow(message);
      expect(mockPrisma.guildExpedition.create).not.toHaveBeenCalled();
    });

    it('fills the rooms with the mobs of the guild season', async () => {
      mockPrisma.guildMember.findUnique.mockResolvedValue(
        makeMembershipRow({ guild: makeGuildRow({ seasonId: SEASON_ID }) }),
      );
      mockPrisma.guildMember.findMany.mockResolvedValue([]);
      mockPrisma.guildExpedition.findFirst.mockResolvedValue(null);
      mockPrisma.expeditionCooldown.findUnique.mockResolvedValue(null);
      mockPrisma.guildExpedition.create.mockResolvedValue(makeExpeditionRow());
      vi.mocked(getCachedExpeditionMobTemplates).mockResolvedValueOnce(makeRaidMobTemplates());

      await launchExpedition(PLAYER_ID, 1);

      expect(generateExpeditionRooms).toHaveBeenCalledWith(
        0,
        expect.objectContaining({ miniBoss: expect.objectContaining({ hp: 4321 }) }),
      );
    });

    it('rejects non-officer role', async () => {
      mockPrisma.guildMember.findUnique.mockResolvedValue(
        makeMembershipRow({ role: 'member' }),
      );

      await expect(launchExpedition(PLAYER_ID, 1)).rejects.toThrow(
        'Only officers and leaders can launch expeditions',
      );
    });

    it('rejects insufficient treasury', async () => {
      mockPrisma.guildMember.findUnique.mockResolvedValue(
        makeMembershipRow({ guild: makeGuildRow({ treasuryTurns: 100 }) }),
      );
      mockPrisma.guildExpedition.findFirst.mockResolvedValue(null);
      mockPrisma.expeditionCooldown.findUnique.mockResolvedValue(null);

      await expect(launchExpedition(PLAYER_ID, 1)).rejects.toThrow(
        'Insufficient guild treasury',
      );
    });

    it('rejects when active expedition exists', async () => {
      mockPrisma.guildMember.findUnique.mockResolvedValue(makeMembershipRow());
      // First findFirst call → active expedition found
      mockPrisma.guildExpedition.findFirst.mockResolvedValueOnce(makeExpeditionRow());
      mockPrisma.expeditionCooldown.findUnique.mockResolvedValue(null);
      mockPrisma.guildExpedition.findFirst.mockResolvedValueOnce(null); // no between cooldown

      await expect(launchExpedition(PLAYER_ID, 1)).rejects.toThrow(
        'Guild already has an active expedition',
      );
    });

    it('rejects when weekly tier cooldown not met', async () => {
      mockPrisma.guildMember.findUnique.mockResolvedValue(makeMembershipRow());
      // No active expedition
      mockPrisma.guildExpedition.findFirst.mockResolvedValueOnce(null);
      // Player has active per-tier cooldown
      mockPrisma.expeditionCooldown.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        tier: 1,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      mockPrisma.guildExpedition.findFirst.mockResolvedValueOnce(null); // no between cooldown

      await expect(launchExpedition(PLAYER_ID, 1)).rejects.toThrow(
        'Weekly cooldown for this tier has not expired',
      );
    });

    it('rejects invalid tier', async () => {
      await expect(launchExpedition(PLAYER_ID, 0)).rejects.toThrow(
        'Tier must be 1, 2, or 3',
      );
      await expect(launchExpedition(PLAYER_ID, 4)).rejects.toThrow(
        'Tier must be 1, 2, or 3',
      );
    });
  });

  // =========================================================================
  // signUpForExpedition
  // =========================================================================

  describe('signUpForExpedition', () => {
    it('creates member record and deducts the shared cost', async () => {
      vi.mocked(getGameNumbers).mockResolvedValueOnce({
        ...ORIGINAL_GAME_NUMBERS,
        'EXPEDITION_CONSTANTS.SIGNUP_TURN_COST': 350,
      });
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow(),
      );
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'member',
      });
      mockPrisma.player.findUnique.mockResolvedValue({
        characterLevel: 15,
        username: 'TestPlayer',
      });
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(null);
      mockPrisma.guildExpeditionMember.create.mockResolvedValue(makeMemberRow());
      vi.mocked(getWornSetIds).mockResolvedValueOnce(['vanguard', 'vanguard']);

      const result = await signUpForExpedition(EXPEDITION_ID, PLAYER_ID);

      expect(result.playerId).toBe(PLAYER_ID);
      expect(result.username).toBe('TestPlayer');
      expect(spendPlayerTurnsTx).toHaveBeenCalledWith(expect.anything(), PLAYER_ID, 350);
      // Like a round, it holds the expedition before the player
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledBefore(vi.mocked(spendPlayerTurnsTx));
      expect(mockPrisma.guildExpeditionMember.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            expeditionId: EXPEDITION_ID,
            playerId: PLAYER_ID,
            // 175, and 10% more for two pieces of Vanguard
            currentHp: 192,
            maxHp: 192,
          }),
        }),
      );
    });

    it('rejects wrong guild', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: 'different-guild',
        role: 'member',
      });

      await expect(signUpForExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'You are not in this guild',
      );
    });

    it('rejects level too low', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'member',
      });
      mockPrisma.player.findUnique.mockResolvedValue({
        characterLevel: 5,
        username: 'TestPlayer',
      });

      await expect(signUpForExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'Character level 10 required for tier 1',
      );
    });

    it('uses the level requirement that is set now', async () => {
      vi.mocked(getGameNumbers).mockResolvedValueOnce({
        ...ORIGINAL_GAME_NUMBERS,
        'EXPEDITION_CONSTANTS.LEVEL_REQUIREMENT_BY_TIER.1': 15,
      });
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'member',
      });
      mockPrisma.player.findUnique.mockResolvedValue({
        characterLevel: 14,
        username: 'TestPlayer',
      });

      await expect(signUpForExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'Character level 15 required for tier 1',
      );
    });

    it('rejects already signed up', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'member',
      });
      mockPrisma.player.findUnique.mockResolvedValue({
        characterLevel: 15,
        username: 'TestPlayer',
      });
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(makeMemberRow());

      await expect(signUpForExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'Already signed up for this expedition',
      );
    });

    it('rejects expedition not recruiting', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress' }),
      );

      await expect(signUpForExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'Expedition is not recruiting',
      );
    });

    it('rejects expedition that has just started', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'member',
      });
      mockPrisma.player.findUnique.mockResolvedValue({
        characterLevel: 15,
        username: 'TestPlayer',
      });
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(null);
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });

      await expect(signUpForExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'Expedition is not recruiting',
      );
      expect(mockPrisma.guildExpeditionMember.create).not.toHaveBeenCalled();
    });

    it('rejects recovering player', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'member',
      });
      mockPrisma.player.findUnique.mockResolvedValue({
        characterLevel: 15,
        username: 'TestPlayer',
      });
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(null);
      vi.mocked(getHpState).mockResolvedValueOnce({
        currentHp: 0,
        maxHp: 100,
        isRecovering: true,
        recoveryCost: 500,
        regenPerSecond: 0.4,
        lastHpRegenAt: new Date().toISOString(),
      });

      await expect(signUpForExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'Cannot sign up while recovering',
      );
    });
  });

  // =========================================================================
  // getActiveExpedition
  // =========================================================================

  describe('getActiveExpedition', () => {
    it('returns expedition data when active', async () => {
      mockPrisma.guildExpedition.findFirst.mockResolvedValue(makeExpeditionRow());

      const result = await getActiveExpedition(GUILD_ID);

      expect(result).not.toBeNull();
      expect(result!.guildId).toBe(GUILD_ID);
      expect(result!.status).toBe('recruiting');
    });

    it('returns null when no active expedition', async () => {
      mockPrisma.guildExpedition.findFirst.mockResolvedValue(null);

      const result = await getActiveExpedition(GUILD_ID);
      expect(result).toBeNull();
    });
  });

  // =========================================================================
  // getExpeditionStatus
  // =========================================================================

  describe('getExpeditionStatus', () => {
    it('returns expedition with members', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([makeMemberRow()]);

      const result = await getExpeditionStatus(EXPEDITION_ID);

      expect(result).not.toBeNull();
      expect(result!.expedition.id).toBe(EXPEDITION_ID);
      expect(result!.members).toHaveLength(1);
      expect(result!.members[0].playerId).toBe(PLAYER_ID);
    });

    it('returns null for nonexistent expedition', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(null);

      const result = await getExpeditionStatus('nonexistent');
      expect(result).toBeNull();
    });
  });

  // =========================================================================
  // expedition lifecycle scheduling hooks
  // =========================================================================

  describe('expedition lifecycle scheduling hooks', () => {
    const fullRoomDefs = [
      {
        roomIndex: 0,
        roomType: 'trash',
        mobs: [{
          id: 'mob-0-0',
          mobTemplateId: 'tmpl-1',
          name: 'Goblin',
          prefix: null,
          hp: 100,
          maxHp: 100,
          stats: { hp: 100, maxHp: 100, attack: 10, accuracy: 10, defence: 5, magicDefence: 3, dodge: 2, evasion: 0, damageMin: 5, damageMax: 10, speed: 0, damageType: 'physical' },
          actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
          activeEffects: [],
        }],
      },
      { roomIndex: 1, roomType: 'elite', mobs: [] },
      { roomIndex: 2, roomType: 'final_boss', mobs: [] },
    ];

    function setupLaunch() {
      mockPrisma.guildMember.findUnique.mockResolvedValue(makeMembershipRow());
      mockPrisma.guildMember.findMany.mockResolvedValue([{ playerId: PLAYER_ID }]);
      mockPrisma.guildExpedition.findFirst.mockResolvedValue(null);
      mockPrisma.expeditionCooldown.findUnique.mockResolvedValue(null);
      mockPrisma.guildExpedition.create.mockResolvedValue(makeExpeditionRow());
      mockPrisma.guildLog.create.mockResolvedValue({});
    }

    it('launchExpedition schedules the signup window', async () => {
      setupLaunch();

      await launchExpedition(PLAYER_ID, 1);

      expect(roundTimerRegistry.schedule).toHaveBeenCalledWith(
        'guildExpedition',
        EXPEDITION_ID,
        expect.any(Date),
        getIo,
      );
    });

    function setupForceStart() {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'recruiting', _count: { members: 2 } }),
      );
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'officer',
      });
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([makeMemberRow()]);
      mockPrisma.guildLog.create.mockResolvedValue({});
    }

    it('forceStartExpedition reschedules at new combat nextRoundAt', async () => {
      setupForceStart();

      await forceStartExpedition(EXPEDITION_ID, PLAYER_ID);

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledWith({
        where: { id: EXPEDITION_ID, status: 'recruiting' },
        data: expect.objectContaining({ status: 'in_progress' }),
      });
      expect(roundTimerRegistry.schedule).toHaveBeenCalledWith(
        'guildExpedition',
        EXPEDITION_ID,
        expect.any(Date),
        getIo,
      );
    });

    it('forceStartExpedition leaves an expedition alone that has just started', async () => {
      setupForceStart();
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });

      await expect(forceStartExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow('not in recruiting phase');
      expect(roundTimerRegistry.schedule).not.toHaveBeenCalled();
    });

    it('forceStartExpedition says that it has started even if the guild log fails', async () => {
      setupForceStart();
      vi.mocked(addGuildLog).mockRejectedValueOnce(new Error('Connection lost'));

      expect(await forceStartExpedition(EXPEDITION_ID, PLAYER_ID)).toMatchObject({ success: true });
      expect(addGuildLog).toHaveBeenCalledOnce();
    });

    it('recruiting failure cancels', async () => {
      mockPrisma.guildExpedition.findMany.mockResolvedValue([
        makeExpeditionRow({
          status: 'recruiting',
          nextRoundAt: new Date(Date.now() - 1000),
          _count: { members: 0 },
        }),
      ]);
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 1 });
      vi.mocked(addGuildLog).mockRejectedValueOnce(new Error('Connection lost'));

      await checkAndResolveExpeditionRounds(null);

      expect(roundTimerRegistry.cancel).toHaveBeenCalledWith('guildExpedition', EXPEDITION_ID);
      // The bots go even if the guild log fails
      expect(mockPrisma.guildExpeditionMember.findMany).toHaveBeenCalledOnce();
    });

    it('combat round continuation reschedules', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          status: 'in_progress',
          roundNumber: 0,
          roomDefinitions: fullRoomDefs,
          members: [makeMemberRow()],
          nextRoundAt: new Date(Date.now() - 1000),
        }),
      );
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildExpeditionMember.updateMany.mockResolvedValue({ count: 1 });

      await resolveExpeditionRound(EXPEDITION_ID, null);

      expect(roundTimerRegistry.schedule).toHaveBeenCalledWith(
        'guildExpedition',
        EXPEDITION_ID,
        expect.any(Date),
        getIo,
      );
    });

    it('wipe with retry reschedules recruiting window', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          status: 'in_progress',
          expeditionAttemptLogs: [],
          members: [{ playerId: PLAYER_ID, totalDamage: 50n, totalHealing: 0n, player: { username: 'TestPlayer' } }],
        }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([]);
      mockPrisma.guildExpeditionMember.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildLog.create.mockResolvedValue({});

      await handleWipe(seen());

      expect(roundTimerRegistry.schedule).toHaveBeenCalledWith(
        'guildExpedition',
        EXPEDITION_ID,
        expect.any(Date),
        getIo,
      );
    });

    it('max-attempt wipe cancels', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          status: 'in_progress',
          expeditionAttemptLogs: [],
          members: [{ playerId: PLAYER_ID, totalDamage: 50n, totalHealing: 0n, player: { username: 'TestPlayer' } }],
        }),
      );
      mockPrisma.guildLog.create.mockResolvedValue({});

      await handleWipe(seen({ wipeCount: 999 }));

      expect(roundTimerRegistry.cancel).toHaveBeenCalledWith('guildExpedition', EXPEDITION_ID);
    });

    it('completeExpedition cancels', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          status: 'in_progress',
          members: [makeMemberRow()],
        }),
      );
      mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guild.update.mockResolvedValue({});
      mockPrisma.guildLog.create.mockResolvedValue({});

      await completeExpedition(seen());

      expect(roundTimerRegistry.cancel).toHaveBeenCalledWith('guildExpedition', EXPEDITION_ID);
    });

    it('abandonExpedition cancels', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          status: 'recruiting',
          members: [{ playerId: PLAYER_ID, totalDamage: 0n, totalHealing: 0n }],
        }),
      );
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'officer',
      });
      mockPrisma.guildLog.create.mockResolvedValue({});

      await abandonExpedition(EXPEDITION_ID, PLAYER_ID);

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledWith({
        where: { id: EXPEDITION_ID, status: { in: ['recruiting', 'in_progress'] } },
        data: expect.objectContaining({ status: 'failed' }),
      });
      expect(roundTimerRegistry.cancel).toHaveBeenCalledWith('guildExpedition', EXPEDITION_ID);
    });

    it('abandonExpedition removes the bots even if the cooldowns and the guild log fail', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow({ members: [makeMemberRow()] }));
      mockPrisma.guildMember.findUnique.mockResolvedValue(makeMembershipRow());
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([{ playerId: PLAYER_ID }]);
      vi.mocked(mockPrisma.expeditionCooldown.createMany).mockRejectedValueOnce(new Error('Connection lost'));
      vi.mocked(addGuildLog).mockRejectedValueOnce(new Error('Connection lost'));

      await abandonExpedition(EXPEDITION_ID, PLAYER_ID);

      expect(mockPrisma.expeditionCooldown.createMany).toHaveBeenCalledOnce();
      expect(addGuildLog).toHaveBeenCalledOnce();
      expect(mockPrisma.player.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { id: { in: [PLAYER_ID] } } });
    });

    it('abandonExpedition leaves an expedition alone that has just ended', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', members: [] }),
      );
      mockPrisma.guildMember.findUnique.mockResolvedValue({
        playerId: PLAYER_ID,
        guildId: GUILD_ID,
        role: 'officer',
      });
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });

      await expect(abandonExpedition(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow('Expedition is not active');
      expect(clearRoomSnapshots).not.toHaveBeenCalled();
      expect(roundTimerRegistry.cancel).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // resolveDueExpeditionStep
  // =========================================================================

  describe('resolveDueExpeditionStep', () => {
    it('no-ops when expedition status is neither recruiting nor in_progress', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          id: 'e1',
          status: 'completed',
          nextRoundAt: new Date(),
        }),
      );

      await resolveDueExpeditionStep('e1', null);

      expect(mockPrisma.guildExpedition.updateMany).not.toHaveBeenCalled();
      // A time in the past would come back at once, again and again
      expect(roundTimerRegistry.schedule).not.toHaveBeenCalled();
    });

    it('leaves a room alone that another server is just opening', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          id: 'e1',
          status: 'in_progress',
          nextRoundAt: null,
          members: [makeMemberRow()],
        }),
      );

      await resolveDueExpeditionStep('e1', null);

      expect(resolveRaidRound).not.toHaveBeenCalled();
      expect(mockPrisma.guildExpedition.updateMany).not.toHaveBeenCalled();
      expect(roundTimerRegistry.schedule).not.toHaveBeenCalled();
    });

    describe('when another server is faster', () => {
      const nextRoundAt = new Date(Date.now() + 30_000);
      const inProgress = (overrides: Record<string, unknown>) => (
        makeExpeditionRow({ status: 'in_progress', members: [makeMemberRow()], ...overrides })
      );
      const due = inProgress({ nextRoundAt: new Date(Date.now() - 1000) });

      it('waits for the next round as well', async () => {
        mockPrisma.guildExpedition.findUnique
          .mockResolvedValueOnce(due)
          .mockResolvedValueOnce(due)
          .mockResolvedValue(inProgress({ roundNumber: 1, nextRoundAt }));
        mockPrisma.guildExpedition.updateMany.mockResolvedValueOnce({ count: 0 });

        await resolveDueExpeditionStep(EXPEDITION_ID, null);

        expect(resolveRaidRound).toHaveBeenCalledOnce();
        expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledOnce();
        expect(roundTimerRegistry.schedule).toHaveBeenCalledExactlyOnceWith('guildExpedition', EXPEDITION_ID, nextRoundAt, getIo);
      });

      it('leaves the room if the other one has not done so yet', async () => {
        const cleared = inProgress({ roundNumber: 1, nextRoundAt: null, roomDefinitions: clearFirstRoom(due.roomDefinitions) });
        mockPrisma.guildExpedition.findUnique
          .mockResolvedValueOnce(due)
          .mockResolvedValueOnce(due)
          .mockResolvedValueOnce(cleared)
          .mockResolvedValueOnce(cleared)
          .mockResolvedValue(inProgress({ currentRoom: 1, nextRoundAt }));
        mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([makeMemberRow()]);
        mockPrisma.guildExpedition.updateMany.mockResolvedValueOnce({ count: 0 });

        await resolveDueExpeditionStep(EXPEDITION_ID, null);

        expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledTimes(2);
        expect(mockPrisma.guildExpedition.updateMany).toHaveBeenLastCalledWith({
          where: { ...seen({ roundNumber: 1 }), status: 'in_progress' },
          data: expect.objectContaining({ currentRoom: 1 }),
        });
        expect(roundTimerRegistry.schedule).toHaveBeenLastCalledWith('guildExpedition', EXPEDITION_ID, nextRoundAt, getIo);
      });
    });

    it('waits for a nextRoundAt that is in the future', async () => {
      const nextRoundAt = new Date(Date.now() + 30_000);
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          id: 'e1',
          status: 'in_progress',
          nextRoundAt,
        }),
      );

      await resolveDueExpeditionStep('e1', null);

      expect(mockPrisma.guildExpedition.updateMany).not.toHaveBeenCalled();
      expect(roundTimerRegistry.schedule).toHaveBeenCalledExactlyOnceWith('guildExpedition', 'e1', nextRoundAt, getIo);
    });

    it('waits once more when its timer came a moment too early', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        const nextRoundAt = new Date(Date.now() + 1);
        const row = makeExpeditionRow({ id: 'e1', status: 'in_progress', nextRoundAt });
        mockPrisma.guildExpedition.findUnique
          .mockResolvedValueOnce(row)
          .mockResolvedValueOnce(row)
          .mockImplementationOnce(async () => {
            vi.setSystemTime(nextRoundAt);
            return row;
          });

        await resolveDueExpeditionStep('e1', null);

        expect(mockPrisma.guildExpedition.updateMany).not.toHaveBeenCalled();
        expect(roundTimerRegistry.schedule).toHaveBeenCalledExactlyOnceWith('guildExpedition', 'e1', nextRoundAt, getIo);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // =========================================================================
  // checkAndResolveExpeditionRounds
  // =========================================================================

  describe('checkAndResolveExpeditionRounds', () => {
    it('transitions recruiting to in_progress when enough members', async () => {
      mockPrisma.guildExpedition.findMany.mockResolvedValue([
        makeExpeditionRow({
          status: 'recruiting',
          nextRoundAt: new Date(Date.now() - 1000),
          _count: { members: 5 },
        }),
      ]);
      // getMembers helper calls
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([
        makeMemberRow(),
      ]);
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildLog.create.mockResolvedValue({});

      await checkAndResolveExpeditionRounds(null);

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledWith({
        where: {
          id: EXPEDITION_ID,
          status: 'recruiting',
          nextRoundAt: { lte: expect.any(Date) },
        },
        data: expect.objectContaining({
          status: 'in_progress',
        }),
      });
    });

    it('fails recruiting expedition with too few members', async () => {
      mockPrisma.guildExpedition.findMany.mockResolvedValue([
        makeExpeditionRow({
          status: 'recruiting',
          nextRoundAt: new Date(Date.now() - 1000),
          _count: { members: 2 },
        }),
      ]);
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildLog.create.mockResolvedValue({});

      await checkAndResolveExpeditionRounds(null);

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledWith({
        where: {
          id: EXPEDITION_ID,
          status: 'recruiting',
          nextRoundAt: { lte: expect.any(Date) },
        },
        data: expect.objectContaining({
          status: 'failed',
        }),
      });
    });

    it('does not schedule or log when recruiting start loses the compare-and-swap', async () => {
      mockPrisma.guildExpedition.findMany.mockResolvedValue([
        makeExpeditionRow({
          status: 'recruiting',
          nextRoundAt: new Date(Date.now() - 1000),
          _count: { members: 5 },
        }),
      ]);
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([makeMemberRow()]);
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });
      mockPrisma.guildLog.create.mockResolvedValue({});

      await checkAndResolveExpeditionRounds(null);

      expect(roundTimerRegistry.schedule).not.toHaveBeenCalled();
      expect(addGuildLog).not.toHaveBeenCalled();
    });

    it('does not cancel or log when recruiting failure loses the compare-and-swap', async () => {
      mockPrisma.guildExpedition.findMany.mockResolvedValue([
        makeExpeditionRow({
          status: 'recruiting',
          nextRoundAt: new Date(Date.now() - 1000),
          _count: { members: 1 },
        }),
      ]);
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });
      mockPrisma.guildLog.create.mockResolvedValue({});

      await checkAndResolveExpeditionRounds(null);

      expect(roundTimerRegistry.cancel).not.toHaveBeenCalled();
      expect(addGuildLog).not.toHaveBeenCalled();
    });

    it('goes on with the next expedition when one fails', async () => {
      const due = { status: 'recruiting', nextRoundAt: new Date(Date.now() - 1000), _count: { members: 1 } };
      mockPrisma.guildExpedition.findMany.mockResolvedValue([
        makeExpeditionRow({ ...due, id: 'exp-broken' }),
        makeExpeditionRow(due),
      ]);
      mockPrisma.guildExpedition.updateMany
        .mockRejectedValueOnce(new Error('Connection lost'))
        .mockResolvedValueOnce({ count: 1 });

      await checkAndResolveExpeditionRounds(null);

      expect(roundTimerRegistry.cancel).toHaveBeenCalledExactlyOnceWith('guildExpedition', EXPEDITION_ID);
    });

    it('opens the next room when a server has stopped just before', async () => {
      const row = makeExpeditionRow({ status: 'in_progress', roundNumber: 4, nextRoundAt: null, members: [makeMemberRow()] });
      row.roomDefinitions = clearFirstRoom(row.roomDefinitions);
      mockPrisma.guildExpedition.findMany.mockResolvedValue([row]);
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(row);
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([makeMemberRow()]);

      await checkAndResolveExpeditionRounds(null);

      expect(mockPrisma.guildExpedition.findMany).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        where: {
          status: { in: ['recruiting', 'in_progress'] },
          OR: [{ nextRoundAt: { lte: expect.any(Date) } }, { nextRoundAt: null }],
        },
      }));
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { ...seen({ roundNumber: 4 }), status: 'in_progress' },
        data: expect.objectContaining({ currentRoom: 1 }),
      });
    });
  });

  // =========================================================================
  // resolveExpeditionRound
  // =========================================================================

  describe('resolveExpeditionRound', () => {
    const fullRoomDefs = [
      {
        roomIndex: 0, roomType: 'trash',
        mobs: [{
          id: 'mob-0-0', mobTemplateId: 'tmpl-1', name: 'Goblin', prefix: null,
          hp: 100, maxHp: 100,
          stats: { hp: 100, maxHp: 100, attack: 10, accuracy: 10, defence: 5, magicDefence: 3, dodge: 2, evasion: 0, damageMin: 5, damageMax: 10, speed: 0, damageType: 'physical' },
          actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
          activeEffects: [],
        }],
      },
      { roomIndex: 1, roomType: 'elite', mobs: [] },
      { roomIndex: 2, roomType: 'final_boss', mobs: [] },
    ];

    it('resolves a round and updates member HP', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          guild: { seasonId: SEASON_ID },
          status: 'in_progress',
          roundNumber: 0,
          roomDefinitions: fullRoomDefs,
          members: [makeMemberRow()],
        }),
      );
      vi.mocked(getCachedExpeditionMobTemplates).mockResolvedValueOnce(makeRaidMobTemplates());
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildExpeditionMember.updateMany.mockResolvedValue({ count: 1 });

      await resolveExpeditionRound(EXPEDITION_ID, null);

      // Mobs of the guild season stand ready to be summoned
      const seasonMob = expect.objectContaining({ hp: 4321, maxHp: 4321 });
      expect(vi.mocked(resolveRaidRound)).toHaveBeenCalledWith(
        expect.objectContaining({ summonPool: [seasonMob, seasonMob] }),
      );
      // Atomic optimistic-locked update (roundNumber + roundSummaries + roomDefinitions)
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { ...seen(), status: 'in_progress', nextRoundAt: { not: null } },
          data: expect.objectContaining({ roundNumber: 1 }),
        }),
      );
      // Nobody drank, so nobody is held
      expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
      // Member HP updated
      expect(mockPrisma.guildExpeditionMember.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { expeditionId: EXPEDITION_ID, playerId: PLAYER_ID },
          data: expect.objectContaining({
            currentHp: 90,
            currentStamina: 75,
            currentMana: 48,
          }),
        }),
      );
    });

    it.each([
      { who: 'the last mob and the last member', roomDefinitions: clearFirstRoom(fullRoomDefs), next: { currentRoom: 1 } },
      { who: 'the last member', roomDefinitions: fullRoomDefs, next: { status: 'recruiting', wipeCount: 1 } },
    ])('ends the room when $who fell in the round it has seen', async ({ roomDefinitions, next }) => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          status: 'in_progress',
          roundNumber: 5,
          roomDefinitions,
          members: [makeMemberRow({ currentHp: 0, isKnockedOut: true })],
        }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([]);

      await resolveExpeditionRound(EXPEDITION_ID, null);

      // Another request can save a round after the expedition was read and before its members were read
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { ...seen({ roundNumber: 5 }), status: 'in_progress' },
        data: expect.objectContaining(next),
      });
    });

    it('leaves a cleared room even if its kills could not be saved', async () => {
      clearRoomInNextRound();
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', roomDefinitions: fullRoomDefs, members: [makeMemberRow()] }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([]);
      mockPrisma.playerExpeditionBestiary.upsert.mockRejectedValueOnce(new Error('Connection lost'));

      await resolveExpeditionRound(EXPEDITION_ID, null);

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenLastCalledWith({
        where: { ...seen({ roundNumber: 1 }), status: 'in_progress' },
        data: expect.objectContaining({ currentRoom: 1 }),
      });
    });

    it('keeps the timer if the next room could not be saved', async () => {
      clearRoomInNextRound();
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', roomDefinitions: fullRoomDefs, members: [makeMemberRow()] }),
      );
      mockPrisma.guildExpedition.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockRejectedValueOnce(new Error('Connection lost'));

      await expect(resolveExpeditionRound(EXPEDITION_ID, null)).rejects.toThrow('Connection lost');
      expect(roundTimerRegistry.cancel).not.toHaveBeenCalled();
    });

    describe('with somebody who drinks', () => {
      const potionsConsumed = [{ templateId: 'potion', name: 'Potion', round: 1, healAmount: 50 }];

      beforeEach(() => {
        mockPrisma.guildExpedition.findUnique.mockResolvedValue(
          makeExpeditionRow({ status: 'in_progress', roomDefinitions: fullRoomDefs, members: [makeMemberRow()] }),
        );
        const round = resolveRaidRound({} as Parameters<typeof resolveRaidRound>[0]);
        vi.mocked(resolveRaidRound).mockReturnValueOnce({
          ...round,
          participantResults: [{ ...round.participantResults[0], potionsConsumed }],
        });
      });

      it('saves the round, its members and their potions in one transaction', async () => {
        await resolveExpeditionRound(EXPEDITION_ID, null);

        expect(mockPrisma.$transaction).toHaveBeenCalledBefore(mockPrisma.guildExpedition.updateMany);
        // Holds the expedition first and then the one who drank
        expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledBefore(mockPrisma.$queryRaw);
        expect(mockPrisma.$queryRaw).toHaveBeenCalledExactlyOnceWith(expect.anything(), [PLAYER_ID]);
        expect(mockPrisma.$queryRaw).toHaveBeenCalledBefore(vi.mocked(deductConsumedPotions));
        expect(deductConsumedPotions).toHaveBeenCalledExactlyOnceWith(
          PLAYER_ID,
          potionsConsumed,
          expect.anything(), // tx
        );
      });

      it('leaves everything alone when another request was faster', async () => {
        mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });

        await resolveExpeditionRound(EXPEDITION_ID, null);

        expect(mockPrisma.guildExpeditionMember.updateMany).not.toHaveBeenCalled();
        expect(deductConsumedPotions).not.toHaveBeenCalled();
        expect(roundTimerRegistry.schedule).not.toHaveBeenCalled();
      });
    });

    describe('with pieces of raid sets', () => {
      const noBonuses = { counterTaunts: false, doubleHitPercent: 0, healSplashPercent: 0 };

      /** Resolves a round for somebody who wears these pieces or nothing, and returns who fought. */
      const fightRound = async (roundNumber: number, worn?: string[], member: Record<string, unknown> = {}) => {
        mockPrisma.guildExpedition.findUnique.mockResolvedValue(
          makeExpeditionRow({ status: 'in_progress', roundNumber, roomDefinitions: fullRoomDefs, members: [makeMemberRow(member)] }),
        );
        mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 1 });
        mockPrisma.guildExpeditionMember.updateMany.mockResolvedValue({ count: 1 });
        if (worn) vi.mocked(getWornSetIds).mockResolvedValueOnce(worn);

        await resolveExpeditionRound(EXPEDITION_ID, null);

        return vi.mocked(resolveRaidRound).mock.lastCall![0].participants[0];
      };

      it.each([
        { worn: [], maxHp: 175, critChance: 0.05, manaRegenPerRound: 3 },
        { worn: ['vanguard', 'vanguard', 'sharpshooter', 'sharpshooter'], maxHp: 192, critChance: 0.15, manaRegenPerRound: 3 },
        { worn: ['arcanist', 'arcanist', 'vanguard'], maxHp: 175, critChance: 0.05, manaRegenPerRound: 3.45 },
        { worn: Array(4).fill('vanguard'), maxHp: 192, critChance: 0.05, manaRegenPerRound: 3, counterTaunts: true },
        { worn: Array(4).fill('sharpshooter'), maxHp: 175, critChance: 0.15, manaRegenPerRound: 3, doubleHitPercent: 15 },
        { worn: Array(4).fill('arcanist'), maxHp: 175, critChance: 0.05, manaRegenPerRound: 3.45, healSplashPercent: 30 },
      ])('sends $worn into the fight', async ({ worn, maxHp, critChance, manaRegenPerRound, ...bonuses }) => {
        const fighter = await fightRound(0, worn);

        expect(fighter).toMatchObject({
          maxHp,
          stats: { maxHp, critChance: expect.closeTo(critChance) },
          manaRegenPerRound: expect.closeTo(manaRegenPerRound),
          setBonuses: { ...noBonuses, ...bonuses },
        });
      });

      it('keeps the bonuses of the first round for the whole room', async () => {
        const first = await fightRound(0, Array(4).fill('arcanist'));
        const [, , , snapshot] = vi.mocked(snapshotCombatData).mock.lastCall!;
        vi.mocked(getCombatSnapshot).mockResolvedValueOnce(snapshot);

        expect(await fightRound(1)).toEqual(first);
      });

      it('looks at the gear again when the kept bonuses are gone', async () => {
        expect(await fightRound(1, Array(4).fill('arcanist'))).toMatchObject({ setBonuses: { ...noBonuses, healSplashPercent: 30 } });
      });

      it.each([
        { change: 'came off', worn: [], signedUp: { currentHp: 190, maxHp: 192 }, fighter: { hp: 175, maxHp: 175 } },
        { change: 'stayed on', worn: ['vanguard', 'vanguard'], signedUp: { currentHp: 190, maxHp: 192 }, fighter: { hp: 190, maxHp: 192 } },
        { change: 'was put on', worn: ['vanguard', 'vanguard'], signedUp: { currentHp: 175, maxHp: 175 }, fighter: { hp: 175, maxHp: 192 } },
      ])('fights and rests with the maximum of the room when Vanguard $change after signup', async ({ worn, signedUp, fighter }) => {
        expect(await fightRound(0, worn, signedUp)).toMatchObject(fighter);

        expect(mockPrisma.guildExpeditionMember.updateMany).toHaveBeenCalledExactlyOnceWith({
          where: { expeditionId: EXPEDITION_ID, playerId: PLAYER_ID },
          data: expect.objectContaining({ maxHp: fighter.maxHp }),
        });
      });

      it('saves the maximum of each member', async () => {
        const playerIds = [PLAYER_ID, 'player-2'];
        mockPrisma.guildExpedition.findUnique.mockResolvedValue(
          makeExpeditionRow({
            status: 'in_progress',
            roomDefinitions: fullRoomDefs,
            members: playerIds.map((playerId) => makeMemberRow({ id: `member of ${playerId}`, playerId })),
          }),
        );
        mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 1 });
        vi.mocked(getWornSetIds).mockResolvedValueOnce([]).mockResolvedValueOnce(['vanguard', 'vanguard']);
        const round = resolveRaidRound({} as Parameters<typeof resolveRaidRound>[0]);
        vi.mocked(resolveRaidRound).mockReturnValueOnce({
          ...round,
          participantResults: playerIds.map((playerId) => ({ ...round.participantResults[0], playerId })),
        });

        await resolveExpeditionRound(EXPEDITION_ID, null);

        for (const [playerId, maxHp] of [[PLAYER_ID, 175], ['player-2', 192]]) {
          expect(mockPrisma.guildExpeditionMember.updateMany).toHaveBeenCalledWith({
            where: { expeditionId: EXPEDITION_ID, playerId },
            data: expect.objectContaining({ maxHp }),
          });
        }
      });
    });
  });

  // =========================================================================
  // handleRoomCleared
  // =========================================================================

  describe('handleRoomCleared', () => {
    it('awards tokens to all members', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          status: 'in_progress',
          currentRoom: 0,
          totalRooms: 3,
          members: [makeMemberRow()],
        }),
      );
      mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guild.update.mockResolvedValue({});
      mockPrisma.guildExpeditionMember.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([makeMemberRow()]);
      mockPrisma.guildExpeditionMember.update.mockResolvedValue(makeMemberRow());
      mockPrisma.guildLog.create.mockResolvedValue({});

      await handleRoomCleared(seen());

      // Tier 1 trash room tokens: 5 * 1 = 5 (batched via updateMany)
      expect(mockPrisma.player.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: [PLAYER_ID] } },
          data: { expeditionTokens: { increment: 5 } },
        }),
      );
      // Guild XP per room
      expect(mockPrisma.guild.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: GUILD_ID },
          data: { xp: { increment: 25 } },
        }),
      );
    });

    it('lets each member rest up to their own maximum HP', async () => {
      const members = [
        makeMemberRow({ currentHp: 170, maxHp: 175 }),
        makeMemberRow({ id: 'mem-2', playerId: 'player-2', currentHp: 100, maxHp: 192 }),
      ];
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow({ status: 'in_progress', members }));
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue(members);

      await handleRoomCleared(seen());

      // A rest gives back 20% of the maximum
      for (const [id, currentHp] of [['mem-1', 175], ['mem-2', 138]]) {
        expect(mockPrisma.guildExpeditionMember.update).toHaveBeenCalledWith({
          where: { id },
          data: expect.objectContaining({ currentHp }),
        });
      }
    });

    it('opens the next room as a whole before it rewards anybody', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', members: [makeMemberRow()] }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([makeMemberRow()]);
      const commit = vi.fn();
      mockPrisma.$transaction.mockImplementationOnce(async (work: (client: unknown) => unknown) => {
        const result = await work(mockPrisma);
        commit();
        return result;
      });

      await handleRoomCleared(seen());

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { ...seen(), status: 'in_progress' },
        data: { currentRoom: 1, roundNumber: 0, nextRoundAt: expect.any(Date) },
      });
      // Like a round, it holds the expedition before its members
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledBefore(mockPrisma.guildExpeditionMember.updateMany);
      expect(mockPrisma.guildExpeditionMember.update).toHaveBeenCalledBefore(commit);
      expect(mockPrisma.guildExpedition.update).toHaveBeenCalledBefore(commit);
      expect(commit).toHaveBeenCalledBefore(mockPrisma.player.updateMany);
      expect(commit).toHaveBeenCalledBefore(mockPrisma.guild.update);
      expect(roundTimerRegistry.schedule).toHaveBeenCalledOnce();
    });

    it('changes nothing when another request has left the room or ended the expedition before', async () => {
      // By now it is in the last room of its second attempt
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', currentRoom: 2, wipeCount: 1, members: [makeMemberRow()] }),
      );
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });

      await handleRoomCleared(seen({ currentRoom: 1 }));

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { ...seen({ currentRoom: 1 }), status: 'in_progress' },
        data: { currentRoom: 2, roundNumber: 0, nextRoundAt: expect.any(Date) },
      });
      expect(mockPrisma.guildExpeditionMember.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.player.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.guild.update).not.toHaveBeenCalled();
      expect(roundTimerRegistry.schedule).not.toHaveBeenCalled();
    });

    it('completes the expedition after the last room and rewards both', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', currentRoom: 2, members: [makeMemberRow()] }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([{ playerId: PLAYER_ID }]);

      await handleRoomCleared(seen({ currentRoom: 2 }));

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { ...seen({ currentRoom: 2 }), status: 'in_progress' },
        data: expect.objectContaining({ status: 'completed' }),
      });
      // If the server stops before everything is paid, the members still have to wait before their next expedition
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledBefore(mockPrisma.expeditionCooldown.createMany);
      expect(mockPrisma.expeditionCooldown.createMany).toHaveBeenCalledBefore(mockPrisma.player.updateMany);
      // The final boss, then the bonus of 5 + 8 + 20
      for (const [i, tokens] of [20, 33].entries()) {
        expect(mockPrisma.player.updateMany).toHaveBeenNthCalledWith(i + 1, {
          where: { id: { in: [PLAYER_ID] } },
          data: { expeditionTokens: { increment: tokens } },
        });
      }
      expect(mockPrisma.guild.update).toHaveBeenCalledTimes(2);
      expect(roundTimerRegistry.schedule).not.toHaveBeenCalled();
    });

    it('goes on with the next reward when one fails', async () => {
      const members = [makeMemberRow(), makeMemberRow({ id: 'mem-2', playerId: 'player-2' })];
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', currentRoom: 2, members }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue(members);
      const error = new Error('Connection lost');
      // The cooldowns, the guild log and the bots once, everything else for the room and for the completion or for both members
      vi.mocked(mockPrisma.expeditionCooldown.createMany).mockRejectedValueOnce(error);
      vi.mocked(addGuildLog).mockRejectedValueOnce(error);
      mockPrisma.player.deleteMany.mockRejectedValueOnce(error);
      for (const step of [mockPrisma.player.updateMany, vi.mocked(rollAndGrantLoot), mockPrisma.guild.update]) {
        step.mockRejectedValueOnce(error).mockRejectedValueOnce(error);
      }

      await handleRoomCleared(seen({ currentRoom: 2 }));

      expect(mockPrisma.expeditionCooldown.createMany).toHaveBeenCalledOnce();
      expect(mockPrisma.player.updateMany).toHaveBeenCalledTimes(2);
      expect(vi.mocked(rollAndGrantLoot).mock.calls.map(([playerId]) => playerId)).toEqual([PLAYER_ID, 'player-2']);
      expect(mockPrisma.guild.update).toHaveBeenCalledTimes(2);
      expect(addGuildLog).toHaveBeenCalledOnce();
      expect(notifyPlayer).toHaveBeenCalledTimes(2);
      expect(mockPrisma.player.deleteMany).toHaveBeenCalledOnce();
    });
  });

  // =========================================================================
  // handleWipe
  // =========================================================================

  describe('handleWipe', () => {
    it('resets expedition to recruiting, deletes members, and regenerates rooms', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          guild: { seasonId: SEASON_ID },
          status: 'in_progress',
          expeditionAttemptLogs: [],
          members: [{ playerId: PLAYER_ID, totalDamage: 50n, totalHealing: 0n }],
        }),
      );
      vi.mocked(getCachedExpeditionMobTemplates).mockResolvedValueOnce(makeRaidMobTemplates());
      mockPrisma.guildExpeditionMember.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildLog.create.mockResolvedValue({});

      await handleWipe(seen({ currentRoom: 1 }));

      // Rooms filled with the mobs of the guild season
      expect(generateExpeditionRooms).toHaveBeenCalledWith(
        0,
        expect.objectContaining({ miniBoss: expect.objectContaining({ hp: 4321 }) }),
      );

      // Members deleted for re-signup
      expect(mockPrisma.guildExpeditionMember.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { expeditionId: EXPEDITION_ID },
        }),
      );
      // Expedition reset to recruiting with incremented wipeCount
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { ...seen({ currentRoom: 1 }), status: 'in_progress' },
          data: expect.objectContaining({
            wipeCount: 1,
            status: 'recruiting',
            currentRoom: 0,
            roundNumber: 0,
          }),
        }),
      );
    });

    it.each([
      ['recruits again', 0],
      ['fails', 2],
    ])('does not touch an expedition that has moved on or was abandoned when it %s', async (_what, wipeCount) => {
      // By now the next attempt is in its last room
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', currentRoom: 2, wipeCount: wipeCount + 1, expeditionAttemptLogs: [], members: [] }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([]);
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });

      await handleWipe(seen({ currentRoom: 1, wipeCount }));

      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { ...seen({ currentRoom: 1, wipeCount }), status: 'in_progress' },
        data: expect.objectContaining({ wipeCount: wipeCount + 1 }),
      });
      expect(mockPrisma.guildExpeditionMember.deleteMany).not.toHaveBeenCalled();
      expect(roundTimerRegistry.schedule).not.toHaveBeenCalled();
      expect(roundTimerRegistry.cancel).not.toHaveBeenCalled();
      expect(addGuildLog).not.toHaveBeenCalled();
    });

    it('recruits again even if the bots stay and the guild log fails', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', expeditionAttemptLogs: [], members: [makeMemberRow()] }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([{ playerId: 'bot-1' }]);
      mockPrisma.player.deleteMany.mockRejectedValueOnce(new Error('Connection lost'));
      vi.mocked(addGuildLog).mockRejectedValueOnce(new Error('Connection lost'));

      await handleWipe(seen());

      expect(mockPrisma.player.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { id: { in: ['bot-1'] } } });
      expect(addGuildLog).toHaveBeenCalledOnce();
    });

    it('tells the members about the end even if the cooldowns and the guild log fail', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', wipeCount: 2, expeditionAttemptLogs: [], members: [makeMemberRow()] }),
      );
      mockPrisma.guildExpeditionMember.findMany.mockRejectedValueOnce(new Error('Connection lost'));
      vi.mocked(addGuildLog).mockRejectedValueOnce(new Error('Connection lost'));

      await handleWipe(seen({ wipeCount: 2 }));

      expect(addGuildLog).toHaveBeenCalledOnce();
      expect(notifyPlayer).toHaveBeenCalledExactlyOnceWith(
        PLAYER_ID,
        'expeditionFinished',
        expect.objectContaining({ title: 'Expedition Failed' }),
        expect.anything(),
      );
    });
  });

  // =========================================================================
  // completeExpedition
  // =========================================================================

  describe('completeExpedition', () => {
    it('marks completed and awards bonus tokens', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({
          status: 'in_progress',
          members: [makeMemberRow()],
        }),
      );
      mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guild.update.mockResolvedValue({});
      mockPrisma.guildLog.create.mockResolvedValue({});

      await completeExpedition(seen());

      // Status set to completed
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { ...seen(), status: 'in_progress' },
          data: expect.objectContaining({
            status: 'completed',
          }),
        }),
      );
      // Bonus tokens awarded: (5+8+20) * 1 (tier mult) * 1.0 (bonus mult) = 33 (batched via updateMany)
      expect(mockPrisma.player.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: [PLAYER_ID] } },
          data: { expeditionTokens: { increment: 33 } },
        }),
      );
      // Guild XP completion bonus
      expect(mockPrisma.guild.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: GUILD_ID },
          data: { xp: { increment: 100 } },
        }),
      );
    });

    it('gives no bonus for an expedition that an officer has just abandoned', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress', members: [makeMemberRow()] }),
      );
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });

      await completeExpedition(seen());

      expect(mockPrisma.player.updateMany).not.toHaveBeenCalled();
      expect(mockPrisma.guild.update).not.toHaveBeenCalled();
      expect(addGuildLog).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // recoverFromKO
  // =========================================================================

  describe('recoverFromKO', () => {
    it('recovers KO\'d player: deducts turns, restores HP to 30%, clears KO flag', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress' }),
      );
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(
        makeMemberRow({ isKnockedOut: true, currentHp: 0 }),
      );
      mockPrisma.guildExpeditionMember.updateMany.mockResolvedValue({ count: 1 });
      const updatedMember = makeMemberRow({ isKnockedOut: false, currentHp: 37 });
      mockPrisma.guildExpeditionMember.findUniqueOrThrow.mockResolvedValue(updatedMember);
      vi.mocked(getWornSetIds).mockResolvedValueOnce(['vanguard', 'vanguard']);

      const result = await recoverFromKO(EXPEDITION_ID, PLAYER_ID);

      expect(result.isKnockedOut).toBe(false);
      // Turns deducted
      expect(spendPlayerTurnsTx).toHaveBeenCalledWith(
        expect.anything(), // tx
        PLAYER_ID,
        500, // KO_RECOVERY_TURN_COST
      );
      // HP restored to 30% of maxHp (192 with the bonus of two pieces of Vanguard) and KO flag cleared
      expect(mockPrisma.guildExpeditionMember.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { expeditionId: EXPEDITION_ID, playerId: PLAYER_ID, isKnockedOut: true },
        data: {
          isKnockedOut: false,
          currentHp: 57,
          maxHp: 192,
        },
      });
      // Like a round, it holds the expedition before the player and the member
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledExactlyOnceWith({
        where: { id: EXPEDITION_ID, status: 'in_progress', roundNumber: 0 },
        data: { roundNumber: 0 },
      });
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledBefore(vi.mocked(spendPlayerTurnsTx));
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenCalledBefore(mockPrisma.guildExpeditionMember.updateMany);
    });

    it('rejects recovery when a round has just been fought', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow({ status: 'in_progress' }));
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(makeMemberRow({ isKnockedOut: true, currentHp: 0 }));
      mockPrisma.guildExpedition.updateMany.mockResolvedValue({ count: 0 });

      await expect(recoverFromKO(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow('Can only recover between rooms');
      expect(mockPrisma.guildExpeditionMember.updateMany).not.toHaveBeenCalled();
    });

    it('rejects recovery when the player has just recovered', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(makeExpeditionRow({ status: 'in_progress' }));
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(makeMemberRow({ isKnockedOut: true, currentHp: 0 }));
      mockPrisma.guildExpeditionMember.updateMany.mockResolvedValue({ count: 0 });

      await expect(recoverFromKO(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow('Not knocked out');
      // The turns come back with the transaction
      expect(mockPrisma.$transaction).toHaveBeenCalledBefore(vi.mocked(spendPlayerTurnsTx));
    });

    it('rejects recovery if not knocked out', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress' }),
      );
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(
        makeMemberRow({ isKnockedOut: false }),
      );

      await expect(recoverFromKO(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'Not knocked out',
      );
    });

    it('rejects recovery if not a member', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'in_progress' }),
      );
      mockPrisma.guildExpeditionMember.findUnique.mockResolvedValue(null);

      await expect(recoverFromKO(EXPEDITION_ID, 'stranger')).rejects.toThrow(
        'Not a member of this expedition',
      );
    });

    it('rejects recovery if expedition not in progress', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'recruiting' }),
      );

      await expect(recoverFromKO(EXPEDITION_ID, PLAYER_ID)).rejects.toThrow(
        'Expedition is not in progress',
      );
    });
  });

  // =========================================================================
  // autoResolveRoom
  // =========================================================================

  describe('autoResolveRoom', () => {
    const fullRoomDefs = [
      {
        roomIndex: 0, roomType: 'trash', environmentalDotPercent: 0,
        mobs: [{
          id: 'mob-0-0', mobTemplateId: 'tmpl-1', name: 'Goblin', prefix: null,
          hp: 100, maxHp: 100,
          stats: { hp: 100, maxHp: 100, attack: 10, accuracy: 10, defence: 5, magicDefence: 3, dodge: 2, evasion: 0, damageMin: 5, damageMax: 10, speed: 0, damageType: 'physical' },
          actionTemplate: [{ actionId: 'boss_physical_attack', targetMode: 'single_target' }],
          activeEffects: [],
        }],
      },
      { roomIndex: 1, roomType: 'elite', environmentalDotPercent: 0, mobs: [] },
      { roomIndex: 2, roomType: 'final_boss', environmentalDotPercent: 0, mobs: [] },
    ];

    const inProgressExpedition = (overrides: Record<string, unknown> = {}) =>
      makeExpeditionRow({
        status: 'in_progress',
        roundNumber: 0,
        roomDefinitions: fullRoomDefs,
        members: [makeMemberRow()],
        ...overrides,
      });

    it('rejects when expedition is not in_progress', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        makeExpeditionRow({ status: 'recruiting', members: [makeMemberRow()] }),
      );

      await expect(autoResolveRoom(EXPEDITION_ID)).rejects.toThrow('Expedition is not active');
    });

    it('rejects when roundNumber is not 0', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        inProgressExpedition({ roundNumber: 3 }),
      );

      await expect(autoResolveRoom(EXPEDITION_ID)).rejects.toThrow('Room already has rounds resolved');
    });

    it('does not fight in a room that has just moved on', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(inProgressExpedition());
      mockPrisma.guildExpedition.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(autoResolveRoom(EXPEDITION_ID)).rejects.toThrow('Room was modified by another process');
      expect(resolveRaidRound).not.toHaveBeenCalled();
    });

    it('resolves room clear with bonus tokens', async () => {
      // Mock resolveRaidRound to clear room on first call
      vi.mocked(resolveRaidRound).mockReturnValueOnce({
        mobsAfter: [{ id: 'mob-0-0', hp: 0, maxHp: 100, activeEffects: [], actionTemplate: [] }],
        participantResults: [{
          playerId: PLAYER_ID, actionId: 'normal_attack', targetMobId: 'mob-0-0',
          wasExhausted: false, damageDealt: 100, healingDone: 0, damageTaken: 5,
          hpAfter: 95, staminaAfter: 70, manaAfter: 45,
          templateRoundAfter: 2, isDead: false, hit: true, isCritical: false,
          activeEffectsAfter: [], potionsConsumed: [],
        }],
        mobActionResults: [],
        threatTableAfter: [{ playerId: PLAYER_ID, threat: 100, tauntRoundsRemaining: 0 }],
        roomCleared: true,
        allPlayersDead: false,
        roundLog: { round: 1, roomIndex: 0, phases: { playerAttacks: [], healing: [], mobActions: [], dots: [], outcome: { mobsKilled: 1, playersKnockedOut: 0, roomCleared: true, wipe: false } } },
        allPotionsConsumed: [],
      } as any);

      mockPrisma.guildExpedition.findUnique.mockResolvedValue(inProgressExpedition({ guild: { seasonId: SEASON_ID } }));
      vi.mocked(getCachedExpeditionMobTemplates).mockResolvedValueOnce(makeRaidMobTemplates());
      mockPrisma.guildExpedition.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 1 });
      mockPrisma.guildExpeditionMember.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([makeMemberRow()]);
      mockPrisma.guildExpeditionMember.update.mockResolvedValue(makeMemberRow());
      mockPrisma.player.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guild.update.mockResolvedValue({});
      mockPrisma.guildLog.create.mockResolvedValue({});
      vi.mocked(getWornSetIds).mockResolvedValueOnce(Array(4).fill('vanguard'));

      const calledAt = Date.now();
      const result = await autoResolveRoom(EXPEDITION_ID);

      expect(result.outcome).toBe('cleared');
      expect(result.roundsResolved).toBe(1);
      expect(result.roundLogs).toHaveLength(1);
      const seasonMob = expect.objectContaining({ hp: 4321, maxHp: 4321 });
      const vanguard = expect.objectContaining({ maxHp: 192, setBonuses: expect.objectContaining({ counterTaunts: true }) });
      expect(resolveRaidRound).toHaveBeenCalledWith(
        expect.objectContaining({ participants: [vanguard], summonPool: [seasonMob, seasonMob] }),
      );
      expect(mockPrisma.guildExpeditionMember.updateMany).toHaveBeenNthCalledWith(1, {
        where: { expeditionId: EXPEDITION_ID, playerId: PLAYER_ID },
        data: expect.objectContaining({ currentHp: 95, maxHp: 192 }),
      });
      // Bonus tokens: base 5 * tier_mult 1 * 0.25 = 1
      expect(result.tokensAwarded).toBe(6); // 5 base + 1 bonus

      // The next round is put off by a rest first, so that it still comes if the fight fails, but not sooner than before.
      // The fight is saved only while nobody else has changed that time or fought a round.
      const { nextRoundAt: postponedTo } = mockPrisma.guildExpedition.updateMany.mock.calls[0][0].data;
      expect(postponedTo.getTime()).toBeGreaterThanOrEqual(calledAt + 5 * 60_000);
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenNthCalledWith(1, {
        where: { ...seen(), status: 'in_progress' },
        data: { nextRoundAt: postponedTo },
      });
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenNthCalledWith(2, {
        where: { ...seen(), status: 'in_progress', nextRoundAt: postponedTo },
        data: expect.objectContaining({ roundNumber: 1, nextRoundAt: null }),
      });
    });

    it('answers even if the kills and the bonus could not be saved', async () => {
      clearRoomInNextRound();
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(inProgressExpedition());
      mockPrisma.guildExpeditionMember.findMany.mockResolvedValue([]);
      mockPrisma.playerExpeditionBestiary.upsert.mockRejectedValueOnce(new Error('Connection lost'));
      mockPrisma.player.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockRejectedValueOnce(new Error('Connection lost')); // The bonus

      expect(await autoResolveRoom(EXPEDITION_ID)).toMatchObject({ outcome: 'cleared', tokensAwarded: 6 });
      expect(mockPrisma.player.updateMany).toHaveBeenCalledTimes(2);
      expect(mockPrisma.guildExpedition.updateMany).toHaveBeenLastCalledWith({
        where: { ...seen({ roundNumber: 1 }), status: 'in_progress' },
        data: expect.objectContaining({ currentRoom: 1 }),
      });
    });

    describe('when another request ends the room first', () => {
      beforeEach(() => {
        clearRoomInNextRound();
        mockPrisma.guildExpedition.findUnique.mockResolvedValue(inProgressExpedition());
        mockPrisma.guildExpedition.updateMany
          .mockResolvedValueOnce({ count: 1 })
          .mockResolvedValueOnce({ count: 1 })
          .mockResolvedValueOnce({ count: 0 }); // Leaving the room
      });

      it('adds the bonus to the tokens that the other one has paid', async () => {
        expect(await autoResolveRoom(EXPEDITION_ID)).toMatchObject({ outcome: 'cleared', tokensAwarded: 6 });
        expect(mockPrisma.player.updateMany).toHaveBeenCalledExactlyOnceWith({
          where: { id: { in: [PLAYER_ID] } },
          data: { expeditionTokens: { increment: 1 } },
        });
      });

      it('pays nothing if an officer has given up', async () => {
        mockPrisma.guildExpedition.findUnique
          .mockResolvedValueOnce(inProgressExpedition())
          .mockResolvedValueOnce(inProgressExpedition())
          .mockResolvedValueOnce(inProgressExpedition({ status: 'failed' }));

        expect(await autoResolveRoom(EXPEDITION_ID)).toMatchObject({ outcome: 'cleared', tokensAwarded: 0 });
        expect(mockPrisma.player.updateMany).not.toHaveBeenCalled();
      });

      it('pays the bonus if an officer gives up in the next room', async () => {
        mockPrisma.guildExpedition.findUnique
          .mockResolvedValueOnce(inProgressExpedition())
          .mockResolvedValueOnce(inProgressExpedition())
          .mockResolvedValueOnce(inProgressExpedition({ status: 'failed', currentRoom: 1 }));

        expect(await autoResolveRoom(EXPEDITION_ID)).toMatchObject({ outcome: 'cleared', tokensAwarded: 6 });
        expect(mockPrisma.player.updateMany).toHaveBeenCalledOnce();
      });
    });

    it('resolves wipe when all players die', async () => {
      vi.mocked(resolveRaidRound).mockReturnValueOnce({
        mobsAfter: [{ id: 'mob-0-0', hp: 80, maxHp: 100, activeEffects: [], actionTemplate: [] }],
        participantResults: [{
          playerId: PLAYER_ID, actionId: 'normal_attack', targetMobId: 'mob-0-0',
          wasExhausted: false, damageDealt: 20, healingDone: 0, damageTaken: 100,
          hpAfter: 0, staminaAfter: 70, manaAfter: 45,
          templateRoundAfter: 2, isDead: true, hit: true, isCritical: false,
          activeEffectsAfter: [], potionsConsumed: [],
        }],
        mobActionResults: [],
        threatTableAfter: [{ playerId: PLAYER_ID, threat: 20, tauntRoundsRemaining: 0 }],
        roomCleared: false,
        allPlayersDead: true,
        roundLog: { round: 1, roomIndex: 0, phases: { playerAttacks: [], healing: [], mobActions: [], dots: [], outcome: { mobsKilled: 0, playersKnockedOut: 1, roomCleared: false, wipe: true } } },
        allPotionsConsumed: [],
      } as any);

      mockPrisma.guildExpedition.findUnique.mockResolvedValue(inProgressExpedition({ wipeCount: 0, expeditionAttemptLogs: [] }));
      mockPrisma.guildExpedition.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 1 });
      mockPrisma.guildExpeditionMember.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildExpeditionMember.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildLog.create.mockResolvedValue({});

      const result = await autoResolveRoom(EXPEDITION_ID);

      expect(result.outcome).toBe('wiped');
      expect(result.roundsResolved).toBe(1);
      expect(result.tokensAwarded).toBe(0);
      expect(mockPrisma.guildExpedition.updateMany.mock.calls[1][0].data).toMatchObject({ roundNumber: 1, nextRoundAt: null });
    });

    it('leaves a time for the next round if nobody has won after the last round', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(inProgressExpedition({ expeditionAttemptLogs: [] }));

      expect(await autoResolveRoom(EXPEDITION_ID)).toMatchObject({ outcome: 'wiped', roundsResolved: 100 });

      const [[postponed], [fought]] = mockPrisma.guildExpedition.updateMany.mock.calls;
      expect(fought.data).toMatchObject({ roundNumber: 100, nextRoundAt: postponed.data.nextRoundAt });
    });

    it.each([
      ['the fight', 1],
      ['the next room', 2],
    ])('keeps the timer if %s could not be saved', async (_what, savedBefore) => {
      clearRoomInNextRound();
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(inProgressExpedition());
      for (let i = 0; i < savedBefore; i++) mockPrisma.guildExpedition.updateMany.mockResolvedValueOnce({ count: 1 });
      mockPrisma.guildExpedition.updateMany.mockRejectedValueOnce(new Error('Connection lost'));

      await expect(autoResolveRoom(EXPEDITION_ID)).rejects.toThrow('Connection lost');
      expect(roundTimerRegistry.cancel).not.toHaveBeenCalled();
    });

    it('returns early wipe when no alive members', async () => {
      mockPrisma.guildExpedition.findUnique.mockResolvedValue(
        inProgressExpedition({
          members: [makeMemberRow({ isKnockedOut: true, currentHp: 0 })],
          wipeCount: 0,
          expeditionAttemptLogs: [],
        }),
      );
      mockPrisma.guildExpeditionMember.deleteMany.mockResolvedValue({ count: 1 });
      mockPrisma.guildLog.create.mockResolvedValue({});

      const result = await autoResolveRoom(EXPEDITION_ID);

      expect(result.outcome).toBe('wiped');
      expect(result.roundsResolved).toBe(0);
      expect(result.roundLogs).toHaveLength(0);
      // resolveRaidRound should not have been called
      expect(resolveRaidRound).not.toHaveBeenCalled();
    });

    it('throws on concurrent modification (optimistic lock fails)', async () => {
      vi.mocked(resolveRaidRound).mockReturnValueOnce({
        mobsAfter: [{ id: 'mob-0-0', hp: 0, maxHp: 100, activeEffects: [], actionTemplate: [] }],
        participantResults: [{
          playerId: PLAYER_ID, actionId: 'normal_attack', targetMobId: 'mob-0-0',
          wasExhausted: false, damageDealt: 100, healingDone: 0, damageTaken: 0,
          hpAfter: 100, staminaAfter: 80, manaAfter: 50,
          templateRoundAfter: 2, isDead: false, hit: true, isCritical: false,
          activeEffectsAfter: [], potionsConsumed: [],
        }],
        mobActionResults: [],
        threatTableAfter: [{ playerId: PLAYER_ID, threat: 100, tauntRoundsRemaining: 0 }],
        roomCleared: true,
        allPlayersDead: false,
        roundLog: { round: 1, roomIndex: 0, phases: { playerAttacks: [], healing: [], mobActions: [], dots: [], outcome: { mobsKilled: 1, playersKnockedOut: 0, roomCleared: true, wipe: false } } },
        allPotionsConsumed: [],
      } as any);

      mockPrisma.guildExpedition.findUnique.mockResolvedValue(inProgressExpedition());
      mockPrisma.guildExpedition.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 }); // Final optimistic lock failed

      await expect(autoResolveRoom(EXPEDITION_ID)).rejects.toThrow('Room was modified by another process');
      expect(roundTimerRegistry.cancel).not.toHaveBeenCalled();
      // The kills count for the request that was faster
      expect(mockPrisma.playerExpeditionBestiary.upsert).not.toHaveBeenCalled();
    });
  });
});
