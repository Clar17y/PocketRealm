import { describe, expect, it } from 'vitest';
import { keepDungeonLootAfterDefeat, rollDungeonDrops } from './dungeonLoot';

const never = () => 0.999;
const always = () => 0;

describe('rollDungeonDrops', () => {
  it('lets a monster drop something once on the first floor, and more often the deeper it is', () => {
    expect([1, 6, 11, 21].map((floor) => rollDungeonDrops('trash', floor, [], true, never))).toEqual([1, 2, 3, 5]);
  });

  it('lets elites and mini-bosses drop more', () => {
    expect(rollDungeonDrops('elite', 1, [], true, never)).toBe(2);
    expect(rollDungeonDrops('mini_boss', 1, [], true, never)).toBe(3);
  });

  it('takes what is left of a whole drop as the chance of one more', () => {
    // On floor 3: 1 + 2 / 5 = 1.4
    expect(rollDungeonDrops('trash', 3, [], true, () => 0.35)).toBe(2);
    expect(rollDungeonDrops('trash', 3, [], true, () => 0.45)).toBe(1);
  });

  it('pays more if the template wins alone, and with Treasure Sense', () => {
    // 2 x 1.5 = 3, and 3 x (1 + 0.25 + 0.125) = 4.125
    expect(rollDungeonDrops('elite', 1, [], false, never)).toBe(3);
    expect(rollDungeonDrops('elite', 1, ['treasure_sense', 'treasure_sense'], false, never)).toBe(4);
    expect(rollDungeonDrops('elite', 1, ['treasure_sense', 'treasure_sense'], false, always)).toBe(5);
  });
});

describe('keepDungeonLootAfterDefeat', () => {
  const loot = [{ itemTemplateId: 'silk', quantity: 7 }, { itemTemplateId: 'gem', quantity: 1 }];

  it('costs half, rounded in favour of the player', () => {
    expect(keepDungeonLootAfterDefeat(loot, [])).toEqual([
      { itemTemplateId: 'silk', quantity: 4 }, { itemTemplateId: 'gem', quantity: 1 },
    ]);
  });

  it('costs less with each Safe Bag, but always something', () => {
    const silkAfter = (bags: number) =>
      keepDungeonLootAfterDefeat([{ quantity: 100 }], Array.from({ length: bags }, () => 'safe_bag' as const))[0]?.quantity;
    expect([0, 1, 2, 3, 20].map(silkAfter)).toEqual([50, 70, 80, 85, 90]);
  });
});
