import type { Metadata } from 'next';
import { JEWELLERY_SET_CONSTANTS } from '@pocketrealm/shared';
import { GameRule } from '@/components/wiki/GameRule';
import { JewellerySetTable } from '@/components/wiki/JewellerySetTable';
import { WikiSection } from '@/components/wiki/WikiSection';

const { SMALL_BONUS_PIECES, BIG_BONUS_PIECES } = JEWELLERY_SET_CONSTANTS;

export const metadata: Metadata = {
  title: 'Jewellery Sets',
  description: 'Which rings, necklaces, and charms belong together, and what two or three of them give.',
};

export default function JewellerySetsPage() {
  return (
    <WikiSection
      title="Jewellery Sets"
      summary={`Some rings, necklaces, and charms belong to a set. Wear ${SMALL_BONUS_PIECES} or ${BIG_BONUS_PIECES} pieces of the same set for a bonus on top of what the pieces give.`}
      related={[
        { label: 'Rarity System', href: '/wiki/items/rarity' },
        { label: 'Forge & Upgrades', href: '/wiki/items/forge' },
        { label: 'Expeditions', href: '/wiki/bosses/expeditions' },
      ]}
    >
      <GameRule
        name="JEWELLERY_SET_CONSTANTS.MIGHT_SMALL_BONUS"
        otherwise={<p>The server you play on has no jewellery sets yet.</p>}
      >
        <h2>The Sets</h2>
        <JewellerySetTable />
        <p>
          Power raises your Attack, Ranged Power, and Magic Power alike. The
          bonus for {BIG_BONUS_PIECES} pieces replaces the one for{' '}
          {SMALL_BONUS_PIECES}.
        </p>

        <h2>Rules</h2>
        <ul>
          <li>
            The bonus counts like the stats of a piece: in every kind of fight,
            and Luck also in crafting, in gathering, and at the forge.
          </li>
          <li>Neither the rarity of a piece nor its bonus stats matter.</li>
          <li>A broken piece does not count.</li>
        </ul>
      </GameRule>
    </WikiSection>
  );
}
