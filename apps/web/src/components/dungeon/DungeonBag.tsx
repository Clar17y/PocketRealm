import { DUNGEON_BONUSES } from '@pocketrealm/shared';
import type { DungeonRunView } from '@pocketrealm/shared';
import { PixelCard } from '@/components/PixelCard';
import { DUNGEON_BONUS_COLORS, DUNGEON_BONUS_ICONS } from './dungeonBonusLook';
import { DungeonLoot } from './DungeonLoot';

/** What the player has gathered in this run. */
export function DungeonBag({ bonuses, loot }: Pick<DungeonRunView, 'bonuses' | 'loot'>) {
  return (
    <PixelCard className="space-y-3">
      <h3 className="font-almendra text-lg text-[var(--rpg-text-primary)]">Your Loot So Far</h3>
      <DungeonLoot loot={loot} empty="Nothing yet." />
      {bonuses.length > 0 && (
        <ul aria-label="Your bonuses" className="flex flex-wrap gap-1.5 border-t border-[var(--rpg-border)] pt-3">
          {[...new Set(bonuses)].map((bonusId) => {
            const { kind, name, description } = DUNGEON_BONUSES[bonusId];
            const Icon = DUNGEON_BONUS_ICONS[bonusId];
            const count = bonuses.filter((id) => id === bonusId).length;
            return (
              <li
                key={bonusId}
                title={description}
                className="flex items-center gap-1.5 rounded-full border border-[var(--rpg-border)] bg-[var(--rpg-background)] px-2.5 py-1 text-xs text-[var(--rpg-text-primary)]"
              >
                <Icon size={14} aria-hidden className={DUNGEON_BONUS_COLORS[kind]} />
                {name}{count > 1 && ` ×${count}`}
              </li>
            );
          })}
        </ul>
      )}
    </PixelCard>
  );
}
