import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAllMobPrefixes } from '@pocketrealm/shared';
import { mockPrisma } from '../__test__/setup';
import { incrementStats, resolveAllStats, resolveCrownStats, resolveFamilyKills, resolveAllFamilyKills, resolveStats } from './statsService';

describe('statsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.playerCrown.findMany.mockResolvedValue([]);
  });

  /** A player without any row of their own yet, a guild and a boss included. */
  function mockNewPlayer() {
    mockPrisma.playerStats.findUnique.mockResolvedValue(null);
    mockPrisma.playerBestiary.findMany.mockResolvedValue([]);
    mockPrisma.playerBestiaryPrefix.groupBy.mockResolvedValue([]);
    mockPrisma.playerZoneDiscovery.count.mockResolvedValue(0);
    mockPrisma.playerZoneExploration.findMany.mockResolvedValue([]);
    mockPrisma.playerRecipe.count.mockResolvedValue(0);
    mockPrisma.player.findUnique.mockResolvedValue({ characterLevel: 1 });
    mockPrisma.playerSkill.findFirst.mockResolvedValue(null);
    mockPrisma.pvpRating.findUnique.mockResolvedValue(null);
    mockRawRows({});
  }

  function mockRawRows({ boss = { kills: 0, damage: 0 }, guild }: { boss?: object; guild?: object }) {
    mockPrisma.$queryRaw.mockImplementation(async ({ strings }: { strings: string[] }) =>
      strings[0]!.includes('boss_participants') ? [boss] : guild ? [guild] : []);
  }

  describe('incrementStats', () => {
    it('upserts counter stats with increment values', async () => {
      const updated = { playerId: 'p1', totalCrafts: 1, totalTurnsSpent: 50 };
      mockPrisma.playerStats.upsert.mockResolvedValue(updated);

      await incrementStats('p1', { totalCrafts: 1, totalTurnsSpent: 50 });
      expect(mockPrisma.playerStats.upsert).toHaveBeenCalledWith({
        where: { playerId: 'p1' },
        create: { playerId: 'p1', totalCrafts: 1, totalTurnsSpent: 50 },
        update: { totalCrafts: { increment: 1 }, totalTurnsSpent: { increment: 50 } },
      });
    });

    it('does nothing when all increments are zero', async () => {
      await incrementStats('p1', {});
      expect(mockPrisma.playerStats.upsert).not.toHaveBeenCalled();
    });
  });

  describe('resolveAllStats', () => {
    it('derives stats from the tables they come from', async () => {
      const everyPrefix = getAllMobPrefixes().length;
      mockPrisma.playerBestiary.findMany.mockResolvedValue([{ kills: 20 }, { kills: 2 }, { kills: 0 }]);
      mockPrisma.playerBestiaryPrefix.groupBy.mockResolvedValue([
        { mobTemplateId: 'rat', _count: { _all: everyPrefix } },
        { mobTemplateId: 'wolf', _count: { _all: everyPrefix - 1 } },
      ]);
      mockPrisma.playerZoneDiscovery.count.mockResolvedValue(4);
      mockPrisma.playerZoneExploration.findMany.mockResolvedValue([
        { turnsExplored: 500, zone: { turnsToExplore: 500 } },
        { turnsExplored: 499, zone: { turnsToExplore: 500 } },
        { turnsExplored: 900, zone: { turnsToExplore: null } },
      ]);
      mockPrisma.playerRecipe.count.mockResolvedValue(7);
      mockPrisma.player.findUnique.mockResolvedValue({ characterLevel: 12 });
      mockPrisma.playerSkill.findFirst.mockResolvedValue({ level: 8 });
      mockPrisma.pvpRating.findUnique.mockResolvedValue({ wins: 10, bestWinStreak: 5 });
      mockRawRows({
        boss: { kills: 3, damage: 5000 },
        guild: { guild_level: 6, guild_contracts_completed: 9, guild_turns_contributed: 800, guild_member_count: 11 },
      });
      mockPrisma.playerStats.findUnique.mockResolvedValue({
        playerId: 'p1',
        totalCrafts: 50,
        totalTurnsSpent: 9999,
        totalDeaths: 2,
      });

      expect(await resolveAllStats('p1')).toMatchObject({
        totalKills: 22,
        totalUniqueMonsterKills: 2,
        totalBestiaryCompleted: 1,
        totalZonesDiscovered: 4,
        totalZonesFullyExplored: 1,
        totalRecipesLearned: 7,
        highestCharacterLevel: 12,
        highestSkillLevel: 8,
        totalPvpWins: 10,
        bestPvpWinStreak: 5,
        totalBossKills: 3,
        totalBossDamage: 5000,
        guildLevel: 6,
        guildContractsCompleted: 9,
        guildTurnsContributed: 800,
        guildMemberCount: 11,
        totalCrafts: 50,
        totalTurnsSpent: 9999,
        totalDeaths: 2,
      });
    });

    it('returns zeros when player has no stats', async () => {
      mockNewPlayer();

      const { highestCharacterLevel, highestSkillLevel, ...others } = await resolveAllStats('p1');

      expect([highestCharacterLevel, highestSkillLevel]).toEqual([1, 1]);
      expect(others).toMatchObject({ totalKills: 0, totalCrafts: 0, totalDeaths: 0, totalBossKills: 0, guildLevel: 0 });
      expect(new Set(Object.values(others))).toEqual(new Set([0]));
    });

    it('includes crown stats for achievement progress', async () => {
      mockNewPlayer();
      mockPrisma.playerCrown.findMany.mockResolvedValue([
        { category: 'pvp_wins' },
        { category: 'pvp_rating' },
        { category: 'skill_alchemy' },
      ]);

      const result = await resolveAllStats('p1');

      expect(result.crowns_pvp).toBe(2);
      expect(result.crowns_crafting).toBe(1);
      expect(result.crowns_combat).toBe(0);
    });
  });

  describe('resolveStats', () => {
    it('returns only the requested stats and asks only their tables', async () => {
      mockPrisma.playerBestiary.findMany.mockResolvedValue([{ kills: 3 }]);
      mockPrisma.playerStats.findUnique.mockResolvedValue({ playerId: 'p1', totalTurnsSpent: 100, totalDeaths: 1 });

      expect(await resolveStats('p1', ['totalKills', 'totalTurnsSpent', 'unknown'])).toEqual({
        totalKills: 3,
        totalTurnsSpent: 100,
      });
      expect(mockPrisma.playerCrown.findMany).not.toHaveBeenCalled();
      expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    });
  });

  describe('resolveCrownStats', () => {
    it('counts player crowns by category group', async () => {
      mockPrisma.playerCrown.findMany.mockResolvedValue([
        { category: 'pvp_wins' },
        { category: 'boss_damage' },
        { category: 'skill_foraging' },
        { category: 'guild_level' },
      ]);

      const result = await resolveCrownStats('p1');

      expect(result).toMatchObject({
        crowns_pvp: 1,
        crowns_combat: 1,
        crowns_gathering: 1,
        crowns_crafting: 0,
      });
      expect(result).not.toHaveProperty('crowns_guild');
    });

    it('resolves requested crown stat keys', async () => {
      mockPrisma.playerCrown.findMany.mockResolvedValue([
        { category: 'pvp_wins' },
        { category: 'pvp_rating' },
      ]);

      const result = await resolveStats('p1', ['crowns_pvp']);

      expect(result).toEqual({ crowns_pvp: 2 });
    });
  });

  describe('resolveFamilyKills', () => {
    it('adds up the kills of the mobs in the family, once for each of their roles', async () => {
      mockPrisma.mobFamilyMember.findMany.mockResolvedValue([
        { mobTemplateId: 'wolf' },
        { mobTemplateId: 'wolf' },
        { mobTemplateId: 'alpha' },
        { mobTemplateId: 'pup' },
      ]);
      mockPrisma.playerBestiary.findMany.mockResolvedValue([
        { mobTemplateId: 'wolf', kills: 20 },
        { mobTemplateId: 'alpha', kills: 2 },
        { mobTemplateId: 'rat', kills: 100 },
      ]);

      const result = await resolveFamilyKills('p1', 'wolves-family-id');
      expect(result).toBe(42);
    });

    it('returns 0 when no kills found', async () => {
      mockPrisma.mobFamilyMember.findMany.mockResolvedValue([{ mobTemplateId: 'wolf' }]);
      mockPrisma.playerBestiary.findMany.mockResolvedValue([]);

      const result = await resolveFamilyKills('p1', 'wolves-family-id');
      expect(result).toBe(0);
    });
  });

  describe('resolveAllFamilyKills', () => {
    it('returns map of family ID to kill count', async () => {
      mockPrisma.$queryRaw.mockResolvedValue([
        { mob_family_id: 'f1', kills: 10 },
        { mob_family_id: 'f2', kills: 25 },
      ]);

      const result = await resolveAllFamilyKills('p1');
      expect(result.get('f1')).toBe(10);
      expect(result.get('f2')).toBe(25);
      expect(result.size).toBe(2);
    });
  });
});
