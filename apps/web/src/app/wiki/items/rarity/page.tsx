import type { Metadata } from 'next';
import { BONUS_STAT_CONSTANTS, ITEM_RARITY_CONSTANTS } from '@pocketrealm/shared';
import { getBonusRange } from '@pocketrealm/game-engine';
import { WikiSection } from '@/components/wiki/WikiSection';
import { titleCaseFromSnake } from '@/lib/format';
import { formatStatRange, prettyStatName } from '@/lib/statFormat';

export const metadata: Metadata = {
  title: 'Rarity System',
  description:
    'Item rarity tiers, bonus stat slots per rarity, and which bonus stats equipment can get.',
};

const { STATS_BY_SLOT, SHARE_OF_OWN } = BONUS_STAT_CONSTANTS;
const rarities = ITEM_RARITY_CONSTANTS.ORDER;
const levels = [1, 10, 20, 30];
const bonuses = [...new Set(Object.values(STATS_BY_SLOT).flat())];

/** Slots that offer the same stats share a row. */
const slotsByStats = new Map<string, string[]>();
for (const [slot, stats] of Object.entries(STATS_BY_SLOT)) {
  const names = stats.map(prettyStatName).join(', ');
  slotsByStats.set(names, [...(slotsByStats.get(names) ?? []), titleCaseFromSnake(slot)]);
}

const percent = (share: number) => `${(share * 100).toFixed(0)}%`;

export default function RarityPage() {
  return (
    <WikiSection
      title="Rarity System"
      summary="Items come in five rarity tiers. Higher rarity grants additional bonus stat slots on equipment."
      related={[
        { label: 'Drop Tables', href: '/wiki/items/drops' },
        { label: 'Forge & Upgrades', href: '/wiki/items/forge' },
        { label: 'Crafting Crits', href: '/wiki/crafting/crits' },
      ]}
    >
      <h2>Rarity Tiers</h2>
      <table className="wiki-table">
        <thead>
          <tr>
            <th>Rarity</th>
            <th>Bonus Stat Slots</th>
          </tr>
        </thead>
        <tbody>
          {rarities.map((r) => (
            <tr key={r}>
              <td className="capitalize">{r}</td>
              <td>{ITEM_RARITY_CONSTANTS.BONUS_SLOTS_BY_RARITY[r as keyof typeof ITEM_RARITY_CONSTANTS.BONUS_SLOTS_BY_RARITY]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Possible Bonus Stats</h2>
      <p>
        Each bonus slot rolls a stat that fits the piece, whether the piece
        comes from the forge, from crafting or from a fight. Each stat comes
        once before any comes twice.
      </p>
      <table className="wiki-table">
        <thead>
          <tr>
            <th>Equipment</th>
            <th>Bonus Stats</th>
          </tr>
        </thead>
        <tbody>
          {[...slotsByStats].map(([stats, slots]) => (
            <tr key={stats}>
              <td>{slots.join(', ')}</td>
              <td>{stats}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Power is the Attack, Ranged Power or Magic Power that the piece already
        has. Gloves without any get Attack if they are heavy, Ranged Power if
        they are medium and Magic Power if they are light. Gloves without a
        weight class get all three.
      </p>

      <h2>Bonus Stat Sizes</h2>
      <p>
        A bonus grows with the level that the piece requires. Crit stats have
        the same range at every level.
      </p>
      <table className="wiki-table">
        <thead>
          <tr>
            <th>Bonus Stat</th>
            {levels.map((level) => <th key={level}>Level {level}</th>)}
          </tr>
        </thead>
        <tbody>
          {bonuses.map((bonus) => (
            <tr key={bonus}>
              <td>{prettyStatName(bonus)}</td>
              {levels.map((requiredLevel) => (
                <td key={requiredLevel}>
                  {formatStatRange(bonus, getBonusRange(bonus, { slot: null, requiredLevel, weightClass: null, baseStats: null }))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Two bonuses depend on the piece itself: a main-hand weapon gets{' '}
        {percent(SHARE_OF_OWN.main_hand.min)} to {percent(SHARE_OF_OWN.main_hand.max)}{' '}
        of its own power, and a backpack{' '}
        {percent(SHARE_OF_OWN.backpack.min)} to {percent(SHARE_OF_OWN.backpack.max)}{' '}
        of its own inventory slots.
      </p>
    </WikiSection>
  );
}
