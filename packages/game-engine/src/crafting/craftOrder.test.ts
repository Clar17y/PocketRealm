import { describe, expect, it } from 'vitest';
import type { CraftOrderRarity, RarityCounts } from '@pocketrealm/shared';
import {
  estimateCraftOrder,
  getCraftOrderChance,
  getCraftOrderSlots,
  getCraftsForChance,
  runCraftOrder,
  type CraftOrder,
} from './craftOrder';

/** Skill 5 levels above the recipe, so the forge is free. 12% uncommon or better, 1.5% rare or better, 0.15% epic. */
const bow = (order: Partial<CraftOrder> = {}): CraftOrder => ({
  rarity: 'epic',
  craft: { skillLevel: 25, requiredLevel: 20, luckStat: 10, itemType: 'weapon' },
  forgeLuck: 10,
  craftTurns: 45,
  gear: { slot: 'main_hand', requiredLevel: 20, weightClass: null, baseStats: { rangedPower: 27 } },
  pieces: 1,
  maxCrafts: 1000,
  craftsInStock: 1000,
  maxTurns: 64_800,
  ...order,
});
/** The same at the level of the recipe: every forging costs all its turns */
const atRecipeLevel = { skillLevel: 20, requiredLevel: 20, luckStat: 0, itemType: 'weapon' } as const;

/** Dice that always come the same (mulberry32) */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const sum = (counts: RarityCounts) => Object.values(counts).reduce((total, count) => total + count, 0);
const runs = (times: number, order: CraftOrder) => {
  const random = seeded(7);
  return Array.from({ length: times }, () => runCraftOrder(order, random));
};
const average = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length;

describe('runCraftOrder', () => {
  it('forges two pieces of a rarity at once and stops with the wanted piece', () => {
    // Two common ones, a forging that works, and a bonus (which one, and its size). Then the same again, and the rare.
    const common = 0.9;
    const works = 0;
    const dice = [common, common, works, 0, 0, common, common, works, 0, 0, works, 0, 0];
    const result = runCraftOrder(bow({ rarity: 'rare' }), () => dice.shift()!);

    expect(result).toMatchObject({
      end: 'done',
      crafts: 4,
      turns: 180,
      finished: 1,
      crafted: { common: 4 },
      forged: { common: 2, uncommon: 1 },
      worked: { common: 2, uncommon: 1 },
    });
    expect(result.pieces).toHaveLength(1);
    expect(result.pieces[0]).toMatchObject({ rarity: 'rare' });
    expect(Object.keys(result.pieces[0]!.bonusStats!)).toHaveLength(2);
    expect(dice).toEqual([]);
  });

  it('loses both pieces if a forging fails', () => {
    const result = runCraftOrder(bow({ maxCrafts: 2 }), () => 0.99);

    expect(result).toMatchObject({ end: 'limit', crafts: 2, pieces: [], crafted: { common: 2 }, forged: { common: 1 }, worked: {} });
  });

  it('takes a piece of a better rarity too', () => {
    const result = runCraftOrder(bow({ rarity: 'rare' }), () => 0);

    expect(result).toMatchObject({ end: 'done', crafts: 1, finished: 1, crafted: { epic: 1 } });
    expect(result.pieces.map((piece) => piece.rarity)).toEqual(['epic']);
  });

  it('makes several pieces and leaves at most one of each lower rarity', () => {
    for (const result of runs(200, bow({ rarity: 'rare', pieces: 4 }))) {
      expect(result.end).toBe('done');
      expect(result.finished).toBe(4);
      const leftOver = result.pieces.slice(4).map((piece) => piece.rarity);
      expect(new Set(leftOver).size).toBe(leftOver.length);
      expect(leftOver).not.toContain('rare');
      expect(result.pieces.length).toBeLessThanOrEqual(getCraftOrderSlots('rare', 4));
      // A forging takes two pieces and gives one back if it works
      expect(result.pieces.length).toBe(result.crafts - 2 * sum(result.forged) + sum(result.worked));
      expect(sum(result.crafted)).toBe(result.crafts);
    }
  });

  it('ends when the materials run out', () => {
    expect(runCraftOrder(bow({ craftsInStock: 1 }), () => 0.9)).toMatchObject({ end: 'materials', crafts: 1, finished: 0 });
  });

  it('never spends more turns than there are, and keeps both pieces that it could not forge', () => {
    // Two crafts for 90 turns, and the forging would take 100
    const short = runCraftOrder(bow({ craft: atRecipeLevel, maxTurns: 189 }), () => 0.9);
    expect(short).toMatchObject({ end: 'turns', crafts: 2, turns: 90, forged: {} });
    expect(short.pieces.map((piece) => piece.rarity)).toEqual(['common', 'common']);

    const enough = runCraftOrder(bow({ craft: atRecipeLevel, maxTurns: 190 }), () => 0.9);
    expect(enough).toMatchObject({ end: 'turns', crafts: 2, turns: 190, forged: { common: 1 }, pieces: [] });

    for (const result of runs(200, bow({ craft: atRecipeLevel, maxTurns: 5_000 }))) {
      expect(result.turns).toBeLessThanOrEqual(5_000);
      expect(result.pieces.length).toBeLessThanOrEqual(getCraftOrderSlots('epic', 1));
    }
  });
});

describe('estimateCraftOrder', () => {
  it.each<[CraftOrderRarity, number]>([['rare', 4_000], ['epic', 1_500]])('fits what orders for %s pieces take', (rarity, times) => {
    for (const craft of [bow().craft, atRecipeLevel]) {
      const order = bow({ rarity, craft, maxCrafts: 100_000, craftsInStock: 100_000, maxTurns: Infinity, pieces: 10 });
      const results = runs(times / 10, order);
      const { crafts, turns } = estimateCraftOrder(order);

      expect(average(results.map((result) => result.crafts)) / 10 / crafts).toBeCloseTo(1, 1);
      expect(average(results.map((result) => result.turns)) / 10 / turns).toBeCloseTo(1, 1);
    }
  });

  it('knows what an epic bow costs', () => {
    const { crafts, turns } = estimateCraftOrder(bow());
    expect(Math.round(crafts)).toBe(126);
    expect(turns).toBeCloseTo(crafts * 45);
  });
});

describe('the chance of an order', () => {
  it('fits the share of orders that are done in time', () => {
    const { crafts } = estimateCraftOrder(bow());
    for (const [pieces, maxCrafts] of [[1, 126], [1, 282], [2, 300]] as const) {
      const done = runs(600, bow({ pieces, maxCrafts })).filter((result) => result.end === 'done').length / 600;
      expect(Math.abs(getCraftOrderChance(crafts, pieces, maxCrafts) - done)).toBeLessThan(0.05);
    }
  });

  it('is turned around by getCraftsForChance', () => {
    const crafts = getCraftsForChance(126, 2, 0.9, 1_000);
    expect(getCraftOrderChance(126, 2, crafts)).toBeGreaterThanOrEqual(0.9);
    expect(getCraftOrderChance(126, 2, crafts - 1)).toBeLessThan(0.9);
    expect(getCraftsForChance(4_000, 1, 0.9, 1_000)).toBe(1_000);
  });
});
