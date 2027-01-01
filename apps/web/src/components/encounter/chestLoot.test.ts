import { describe, expect, it } from 'vitest';
import type { InventoryItemDTO } from '@pocketrealm/shared';
import { chestLoot } from './chestLoot';

function stack(templateId: string, itemType: string, rarity = 'common') {
  return { id: `stack-${templateId}`, templateId, rarity, template: { itemType } } as unknown as InventoryItemDTO;
}

describe('chestLoot', () => {
  it('takes pictures and rarities from the changed backpack', () => {
    const materials = [
      { itemTemplateId: 'hide', name: 'Wolf Hide', quantity: 3 },
      { itemTemplateId: 'helm', name: 'Dark Iron Helm', quantity: 1 },
    ];
    const loot = chestLoot(
      { rarity: 'rare', materials },
      { inventoryAdded: [stack('helm', 'armor', 'uncommon')], inventoryUpdated: [stack('hide', 'material')] },
    );

    expect(loot).toEqual([
      { name: 'Wolf Hide', quantity: 3, rarity: 'common', imageSrc: expect.stringContaining('wolf_hide') },
      { name: 'Dark Iron Helm', quantity: 1, rarity: 'uncommon', imageSrc: expect.stringContaining('dark_iron_helm') },
    ]);
  });

  it('shows a recipe last, and items without a picture if nobody knows more about them', () => {
    const loot = chestLoot({
      rarity: 'common',
      materials: [{ itemTemplateId: 'hide', name: 'Wolf Hide', quantity: 3 }],
      recipe: { recipeId: 'r1', name: 'Wolfhide Boots' },
    });

    expect(loot).toEqual([
      { name: 'Wolf Hide', quantity: 3, rarity: 'common', imageSrc: undefined },
      { name: 'Recipe: Wolfhide Boots', quantity: 1, rarity: 'rare', imageSrc: expect.stringContaining('scroll') },
    ]);
  });
});
