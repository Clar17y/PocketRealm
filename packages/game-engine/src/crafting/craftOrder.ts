import {
  ITEM_RARITY_CONSTANTS,
  type CraftOrderEnd,
  type CraftOrderRarity,
  type ItemRarity,
  type ItemStats,
  type RarityCounts,
} from '@pocketrealm/shared';
import { addStats, rollBonusStats, type BonusGear } from '../items/bonusStats';
import {
  calculateCraftingTurnDiscount,
  calculateForgeUpgradeSuccessChance,
  getBonusSlotCount,
  getForgeUpgradeCost,
  getNextRarity,
} from '../items/itemRarity';
import { calculateCraftingCrit, type CalculateCraftingCritInput } from './craftingCrit';

/** What the odds and the cost of an order depend on */
export interface CraftOrderTerms {
  rarity: CraftOrderRarity;
  craft: CalculateCraftingCritInput;
  /** The Luck that counts in the forge */
  forgeLuck: number;
  /** Turns for one craft */
  craftTurns: number;
}

export interface CraftOrder extends CraftOrderTerms {
  gear: BonusGear;
  /** The order ends with this many pieces of its rarity or better */
  pieces: number;
  maxCrafts: number;
  /** How many crafts the materials allow */
  craftsInStock: number;
  /** Turns that the player can spend, without guild tax */
  maxTurns: number;
}

export interface CraftedPiece {
  rarity: ItemRarity;
  bonusStats: ItemStats | null;
}

export interface CraftOrderResult {
  /** The finished pieces first, then what is left over */
  pieces: CraftedPiece[];
  finished: number;
  crafts: number;
  turns: number;
  end: CraftOrderEnd;
  crafted: RarityCounts;
  forged: RarityCounts;
  worked: RarityCounts;
}

const { ORDER } = ITEM_RARITY_CONSTANTS;
const rankOf = (rarity: ItemRarity) => ORDER.indexOf(rarity);

const getForgeTurns = (rarity: ItemRarity, { craft }: CraftOrderTerms) =>
  calculateCraftingTurnDiscount(getForgeUpgradeCost(rarity) ?? 0, craft.skillLevel, craft.requiredLevel);

/** The most pieces an order can leave behind: the finished ones, and one of each lower rarity */
export function getCraftOrderSlots(rarity: CraftOrderRarity, pieces: number): number {
  return pieces + rankOf(rarity);
}

/**
 * Crafts one piece at a time. As soon as two pieces of the same rarity below the wanted one are there, they go to the forge, with
 * the odds and the turns of a forging by hand: one piece a rarity higher, or both are gone.
 */
export function runCraftOrder(order: CraftOrder, random: () => number = Math.random): CraftOrderResult {
  const finished: CraftedPiece[] = [];
  const spares = new Map<ItemRarity, CraftedPiece>();
  const crafted: RarityCounts = {};
  const forged: RarityCounts = {};
  const worked: RarityCounts = {};
  let unforged: CraftedPiece | null = null;
  let crafts = 0;
  let turns = 0;

  const count = (counts: RarityCounts, rarity: ItemRarity) => { counts[rarity] = (counts[rarity] ?? 0) + 1; };
  const roll = (times: number) => Array.from({ length: times }, random);
  const withBonuses = (rarity: ItemRarity, present: ItemStats, more: number): CraftedPiece => {
    const added = rollBonusStats(order.gear, more, present, { stats: roll(more), sizes: roll(more) });
    return { rarity, bonusStats: added && addStats(present, added) };
  };
  const spend = (cost: number) => {
    if (turns + cost > order.maxTurns) return false;
    turns += cost;
    return true;
  };

  /** False if the turns for a forging are missing */
  const place = (made: CraftedPiece): boolean => {
    let piece = made;
    for (;;) {
      if (rankOf(piece.rarity) >= rankOf(order.rarity)) {
        finished.push(piece);
        return true;
      }
      if (!spares.has(piece.rarity)) {
        spares.set(piece.rarity, piece);
        return true;
      }
      if (!spend(getForgeTurns(piece.rarity, order))) {
        unforged = piece;
        return false;
      }
      spares.delete(piece.rarity);
      count(forged, piece.rarity);
      if (random() >= calculateForgeUpgradeSuccessChance(piece.rarity, order.forgeLuck)!) return true;
      count(worked, piece.rarity);
      piece = withBonuses(getNextRarity(piece.rarity)!, piece.bonusStats ?? {}, 1);
    }
  };

  const work = (): CraftOrderEnd => {
    while (finished.length < order.pieces) {
      if (crafts >= order.maxCrafts) return 'limit';
      if (crafts >= order.craftsInStock) return 'materials';
      if (!spend(order.craftTurns)) return 'turns';
      crafts++;
      const { rarity } = calculateCraftingCrit(order.craft, { critRoll: random() });
      count(crafted, rarity);
      if (!place(withBonuses(rarity, {}, getBonusSlotCount(rarity)))) return 'turns';
    }
    return 'done';
  };

  const end = work();
  const leftOver = [...spares.values(), ...(unforged ? [unforged] : [])].sort((a, b) => rankOf(b.rarity) - rankOf(a.rarity));
  return { pieces: [...finished, ...leftOver], finished: finished.length, crafts, turns, end, crafted, forged, worked };
}

/** Crafts and turns for one finished piece on average, without guild tax */
export function estimateCraftOrder(terms: CraftOrderTerms): { crafts: number; turns: number } {
  const { critChance, rareCraftChance, epicCraftChance } = calculateCraftingCrit(terms.craft, { critRoll: 1 });
  const made: Record<ItemRarity, number> = {
    common: 1 - critChance,
    uncommon: critChance - rareCraftChance,
    rare: rareCraftChance - epicCraftChance,
    epic: epicCraftChance,
    legendary: 0,
  };

  // For one craft, from common up: the forgings of each lower rarity, and what they lift to the next one
  const wanted = rankOf(terms.rarity);
  let turns = terms.craftTurns;
  let lifted = 0;
  for (const rarity of ORDER.slice(0, wanted)) {
    const forgings = (made[rarity] + lifted) / 2;
    turns += forgings * getForgeTurns(rarity, terms);
    lifted = forgings * calculateForgeUpgradeSuccessChance(rarity, terms.forgeLuck)!;
  }
  const finished = ORDER.slice(wanted).reduce((sum, rarity) => sum + made[rarity], lifted);
  return { crafts: 1 / finished, turns: turns / finished };
}

/** The chance that `crafts` bring all `pieces`, if one of them takes `craftsPerPiece` on average */
export function getCraftOrderChance(craftsPerPiece: number, pieces: number, crafts: number): number {
  const expected = crafts / craftsPerPiece;
  let exactly = Math.exp(-expected);
  let tooFew = 0;
  for (let i = 0; i < pieces; i++) {
    tooFew += exactly;
    exactly *= expected / (i + 1);
  }
  return Math.max(0, 1 - tooFew);
}

/** The fewest crafts that bring all `pieces` with this chance, `most` at the most */
export function getCraftsForChance(craftsPerPiece: number, pieces: number, chance: number, most: number): number {
  let crafts = 1;
  while (crafts < most && getCraftOrderChance(craftsPerPiece, pieces, crafts) < chance) crafts++;
  return crafts;
}
