interface Gear {
  currentDurability: number | null;
  template: { maxDurability?: number };
}

/** Broken gear gives no stats. A backpack has no durability, so it never breaks. */
export function isBroken({ currentDurability, template: { maxDurability = 0 } }: Gear): boolean {
  return maxDurability > 0 && (currentDurability ?? maxDurability) <= 0;
}
