import { RARITY_COLORS, RARITY_RANK } from '@/lib/rarity';
import { getStaggerDelay } from '@/lib/animations';
import { PixelButton } from '@/components/PixelButton';
import { PixelCard } from '@/components/PixelCard';
import { LootCard, type LootCardItem } from '@/components/common/LootCard';
import { ModalOverlay } from '@/components/common/ModalOverlay';

interface LootRevealProps {
  items: LootCardItem[];
  onContinue: () => void;
}

const TITLE_BY_RARITY: Record<LootCardItem['rarity'], string> = {
  common: 'Loot Found!',
  uncommon: 'Uncommon Loot!',
  rare: 'Rare Find!',
  epic: 'Epic Discovery!',
  legendary: 'Legendary Drop!',
};

function highestRarity(items: LootCardItem[]): LootCardItem['rarity'] {
  let best: LootCardItem['rarity'] = 'common';
  for (const item of items) {
    if ((RARITY_RANK[item.rarity] ?? 0) > (RARITY_RANK[best] ?? 0)) {
      best = item.rarity;
    }
  }
  return best;
}

export function LootReveal({ items, onContinue }: LootRevealProps) {
  const best = highestRarity(items);
  const gridCols = items.length <= 2 ? 'grid-cols-2' : 'grid-cols-3';

  return (
    <ModalOverlay>
      <PixelCard variant="ornate" className="rpg-screen-enter max-w-sm w-full mx-4">
        <h2
          className="font-almendra text-center text-lg mb-4"
          style={{ color: RARITY_COLORS[best] }}
        >
          {TITLE_BY_RARITY[best]}
        </h2>

        <div className={`grid ${gridCols} gap-3 mb-4`}>
          {items.map((item, i) => (
            <LootCard key={`${item.name}-${i}`} item={item} delay={getStaggerDelay(i)} />
          ))}
        </div>

        <div className="flex justify-center">
          <PixelButton variant="primary" size="sm" onClick={onContinue}>
            Continue
          </PixelButton>
        </div>
      </PixelCard>
    </ModalOverlay>
  );
}
