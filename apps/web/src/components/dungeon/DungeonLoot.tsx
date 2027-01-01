import type { DungeonLootItem } from '@pocketrealm/shared';
import { ItemIcon } from '@/components/common/ItemIcon';
import { itemImageSrc } from '@/lib/assets';

interface DungeonLootProps {
  loot: DungeonLootItem[];
  /** What to say if there is none */
  empty: string;
}

export function DungeonLoot({ loot, empty }: DungeonLootProps) {
  if (loot.length === 0) return <p className="text-sm text-[var(--rpg-text-secondary)]">{empty}</p>;
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
      {loot.map(({ itemTemplateId, name, itemType, quantity }) => (
        <li key={itemTemplateId} className="flex items-center gap-2 text-sm leading-tight text-[var(--rpg-text-primary)]">
          <ItemIcon imageSrc={itemImageSrc(name, itemType)} name="" className="shrink-0" />
          <span>{name}{quantity > 1 && ` ×${quantity}`}</span>
        </li>
      ))}
    </ul>
  );
}
