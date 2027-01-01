import { PixelButton } from '@/components/PixelButton';
import { PixelCard } from '@/components/PixelCard';
import { DungeonLoot } from './DungeonLoot';
import type { EndedRun } from './useDungeon';

interface DungeonEndProps {
  run: EndedRun;
  disabled: boolean;
  onClose: () => void;
}

const TITLES: Record<EndedRun['how'], string> = {
  left: 'You Left the Dungeon',
  fled: 'You Ran Away',
  defeated: 'Defeated',
};

export function DungeonEnd({ run: { how, depth, payout }, disabled, onClose }: DungeonEndProps) {
  return (
    <PixelCard className="space-y-3 text-sm text-[var(--rpg-text-primary)]">
      <h3 className={`font-pixel text-sm ${how === 'left' ? 'text-[var(--rpg-gold)]' : 'text-[var(--rpg-red-light)]'}`}>
        {TITLES[how]}
      </h3>
      <p>
        {depth === 1 ? 'You cleared 1 floor.' : `You cleared ${depth} floors.`}
        {' '}
        {how === 'left' ? 'Your loot:' : 'What you saved of your loot:'}
      </p>
      <DungeonLoot loot={payout.loot} empty="Nothing." />
      {payout.pendingLootSessionId && (
        <p className="text-[var(--rpg-gold)]">Your backpack has no room for all of it. Choose what to keep.</p>
      )}
      <PixelButton className="w-full" disabled={disabled} onClick={onClose}>
        Back to the Entrance
      </PixelButton>
    </PixelCard>
  );
}
