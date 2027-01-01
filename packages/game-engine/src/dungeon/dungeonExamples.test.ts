import { describe, expect, it } from 'vitest';
import type { DungeonBonusId, EncounterMobRole, MobTemplate, RaidParticipant } from '@pocketrealm/shared';
import { applyDungeonBonuses, restAfterDungeonFloor, takeDungeonBonus } from './dungeonBonuses';
import examples from './dungeonExamples.json';
import { getDungeonLootDifficulty, getDungeonLootRarity, keepDungeonLootAfterDefeat, rollDungeonLootCount } from './dungeonLoot';
import { getDungeonMobLevel, getDungeonStrengthPercent, scaleDungeonMob } from './dungeonMobs';

const ids = (bonuses: string[]) => bonuses as DungeonBonusId[];

/** Rattle and Blood test their own dungeon with the same file. So a change here has to reach them too. */
describe('the examples that every server has to follow', () => {
  it('has the same strength, level, chests and zones', () => {
    const results = (pairs: (number | string)[][], rule: (input: number) => number | string) =>
      pairs.map(([input]) => [input, rule(Number(input))]);

    expect(results(examples.strengthPercentByFloor, getDungeonStrengthPercent)).toEqual(examples.strengthPercentByFloor);
    expect(results(examples.mobLevelByPlayerLevel, getDungeonMobLevel)).toEqual(examples.mobLevelByPlayerLevel);
    expect(results(examples.chestRarityByFloor, getDungeonLootRarity)).toEqual(examples.chestRarityByFloor);
    expect(results(examples.zoneDifficultyByPlayerLevel, getDungeonLootDifficulty)).toEqual(examples.zoneDifficultyByPlayerLevel);
  });

  it.each(examples.scaledMobs)('scales a level $mob.level $familyRole for level $playerLevel on floor $floor', (example) => {
    const { mob, familyRole, playerLevel, floor, scaled } = example;
    expect(scaleDungeonMob(mob as unknown as MobTemplate, familyRole, playerLevel, floor)).toEqual({ ...mob, ...scaled });
  });

  it.each(examples.fightersWithBonuses)('strengthens a player with $bonuses on floor $floor', (example) => {
    const { bonuses, playerLevel, floor, after } = example;
    const { maxHp, staminaRegenPerRound, manaRegenPerRound, ...stats } = examples.fighter;
    const fighter = { maxHp, staminaRegenPerRound, manaRegenPerRound, stats: { maxHp, ...stats } } as unknown as RaidParticipant;

    const { stats: statsAfter, ...rest } = applyDungeonBonuses(fighter, ids(bonuses), playerLevel, floor);

    for (const [name, value] of Object.entries({ ...statsAfter, ...rest })) {
      expect(value, name).toBeCloseTo(after[name as keyof typeof after], 10);
    }
  });

  it('gives the same rest and the same bonuses at once', () => {
    for (const { vitals, bonuses, after } of examples.rests) {
      expect(restAfterDungeonFloor(vitals, examples.maximums, ids(bonuses))).toEqual(after);
    }
    for (const { vitals, bonuses, chosen, after } of examples.bonusesTaken) {
      expect(takeDungeonBonus(vitals, examples.maximums, ids(bonuses), chosen as DungeonBonusId)).toEqual(after);
    }
  });

  it('pays and takes the same loot', () => {
    for (const { roles, bonuses, byHand, fewest, most } of examples.finds) {
      const count = (rng: () => number) => rollDungeonLootCount(roles as EncounterMobRole[], ids(bonuses), byHand, rng);
      expect([count(() => 0.999_999), count(() => 0)]).toEqual([fewest, most]);
    }
    for (const { quantity, bonuses, kept } of examples.lootAfterDefeat) {
      expect(keepDungeonLootAfterDefeat([{ quantity }], ids(bonuses))).toEqual([{ quantity: kept }]);
    }
  });
});
