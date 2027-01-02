import type { StateUpdates } from '@pocketrealm/shared';
import type { LootCardItem } from '@/components/common/LootCard';
import type { ChestReward } from '@/lib/api/combat';
import { itemImageSrc, uiIconSrc } from '@/lib/assets';

/** What was in a chest. Its items come without a picture and a rarity, but the changed backpack knows both. */
export function chestLoot(
  { materials, recipe }: ChestReward,
  { inventoryAdded = [], inventoryUpdated = [] }: StateUpdates = {},
): LootCardItem[] {
  const stacks = [...inventoryAdded, ...inventoryUpdated];
  const loot = materials.map(({ itemTemplateId, name, quantity }): LootCardItem => {
    const item = stacks.find(({ templateId }) => templateId === itemTemplateId);
    return { name, quantity, rarity: item?.rarity ?? 'common', imageSrc: item && itemImageSrc(name, item.template.itemType) };
  });
  return recipe
    ? [...loot, { name: `Recipe: ${recipe.name}`, quantity: 1, rarity: 'rare', imageSrc: uiIconSrc('scroll') }]
    : loot;
}
