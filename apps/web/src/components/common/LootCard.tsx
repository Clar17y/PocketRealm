import { RARITY_COLORS, RARITY_GLOW, type Rarity } from '@/lib/rarity';
import { cn } from '@/lib/utils';
import { ItemIcon } from './ItemIcon';

export interface LootCardItem {
  name: string;
  rarity: Rarity;
  quantity: number;
  imageSrc?: string;
}

interface LootCardProps {
  item: LootCardItem;
  /** When the card turns up, as a CSS time */
  delay: string;
}

/** Something that the player has found: its picture, and the colour of its rarity around it. */
export function LootCard({ item: { name, rarity, quantity, imageSrc }, delay }: LootCardProps) {
  return (
    <div
      className={cn(
        'rpg-loot-reveal relative flex flex-col items-center rounded-lg border bg-black/30 p-2 text-center text-xs leading-tight text-[var(--rpg-text-primary)]',
        RARITY_GLOW[rarity],
        rarity === 'legendary' && 'rpg-legendary-flash',
      )}
      style={{ borderColor: RARITY_COLORS[rarity], animationDelay: delay }}
    >
      <ItemIcon imageSrc={imageSrc} name="" size="xl" className="mb-1" />
      {name}
      {quantity > 1 && (
        <span className="absolute right-1 top-1 rounded bg-black/60 px-1 font-pixel text-[10px] font-normal">
          x{quantity}
        </span>
      )}
    </div>
  );
}
