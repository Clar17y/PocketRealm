import { describe, expect, it } from 'vitest';
import {
  getDungeonLootDifficulty,
  getDungeonLootRarity,
  keepDungeonLootAfterDefeat,
  rollDungeonLootCount,
} from './dungeonLoot';

const never = () => 0.999;
const always = () => 0;

describe('getDungeonLootRarity', () => {
  it('gets better on deeper floors', () => {
    expect([1, 2, 3, 5, 6, 10, 11, 15, 16, 40].map(getDungeonLootRarity)).toEqual([
      'common', 'common', 'uncommon', 'uncommon', 'rare', 'rare', 'epic', 'epic', 'legendary', 'legendary',
    ]);
  });
});

describe('getDungeonLootDifficulty', () => {
  it('follows the level of the player', () => {
    expect([1, 4, 5, 9, 10, 17, 18, 27, 28, 95].map(getDungeonLootDifficulty)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
});

describe('rollDungeonLootCount', () => {
  it('pays for the number of monsters, and more if the template wins alone', () => {
    // 3 x 0.4 = 1.2, for the template 1.8
    expect(rollDungeonLootCount(['trash', 'trash', 'trash'], [], true, never)).toBe(1);
    expect(rollDungeonLootCount(['trash', 'trash', 'trash'], [], true, always)).toBe(2);
    expect(rollDungeonLootCount(['trash', 'trash', 'trash'], [], false, () => 0.75)).toBe(2);
    expect(rollDungeonLootCount(['trash', 'trash', 'trash'], [], false, () => 0.85)).toBe(1);
  });

  it('pays more for elites and mini-bosses', () => {
    // 0.8 + 1 = 1.8 and 0.8 + 2 = 2.8
    expect(rollDungeonLootCount(['trash', 'elite'], [], true, never)).toBe(1);
    expect(rollDungeonLootCount(['trash', 'mini_boss'], [], true, never)).toBe(2);
  });

  it('pays more with Treasure Sense', () => {
    // 2.8 x 1.5 = 4.2
    expect(rollDungeonLootCount(['trash', 'mini_boss'], ['treasure_sense', 'treasure_sense'], true, never)).toBe(4);
  });
});

describe('keepDungeonLootAfterDefeat', () => {
  const loot = [{ itemTemplateId: 'silk', quantity: 7 }, { itemTemplateId: 'gem', quantity: 1 }];

  it('costs half, rounded in favour of the player', () => {
    expect(keepDungeonLootAfterDefeat(loot, [])).toEqual([
      { itemTemplateId: 'silk', quantity: 4 }, { itemTemplateId: 'gem', quantity: 1 },
    ]);
  });

  it('costs less with Safe Bag and nothing with three of them', () => {
    expect(keepDungeonLootAfterDefeat(loot, ['safe_bag'])[0]).toEqual({ itemTemplateId: 'silk', quantity: 5 });
    expect(keepDungeonLootAfterDefeat(loot, ['safe_bag', 'safe_bag', 'safe_bag'])).toEqual(loot);
  });
});
