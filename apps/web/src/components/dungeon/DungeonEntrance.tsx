import { DUNGEON_CONSTANTS } from '@pocketrealm/shared';
import type { DungeonOverview, DungeonRankingRow } from '@pocketrealm/shared';
import { PixelButton } from '@/components/PixelButton';
import { PixelCard } from '@/components/PixelCard';
import { LeaderboardTable } from '@/components/leaderboard/LeaderboardTable';

interface DungeonEntranceProps {
  overview: DungeonOverview;
  disabled: boolean;
  onEnter: () => void;
}

function formatWeekEnd(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
  });
}

const toLeaderboardEntry = (row: DungeonRankingRow) => ({ ...row, score: row.depth });

export function DungeonEntrance({ overview, disabled, onEnter }: DungeonEntranceProps) {
  const { weekEndsAt, ranking, ownRank } = overview;
  return (
    <>
      <PixelCard variant="ornate" className="space-y-3 text-sm text-[var(--rpg-text-primary)]">
        <h2 className="font-almendra text-2xl text-[var(--rpg-gold)]">Endless Dungeon</h2>
        <p>
          Every floor is harder than the one before. After each you take one of three bonuses, or you leave with your
          loot. A defeat costs {DUNGEON_CONSTANTS.DEFEAT_LOOT_LOSS_PERCENT}% of it.
        </p>
        <p className="text-[var(--rpg-text-secondary)]">
          Everybody meets the same monsters. A new dungeon opens on {formatWeekEnd(weekEndsAt)}.
        </p>
        {ownRank && (
          <p>
            This week you have cleared floor <strong className="text-[var(--rpg-gold)]">{ownRank.depth}</strong>, which
            is place <strong className="text-[var(--rpg-gold)]">{ownRank.rank}</strong>.
          </p>
        )}
        <PixelButton variant="gold" className="w-full" disabled={disabled} onClick={onEnter}>
          Enter the Dungeon
        </PixelButton>
      </PixelCard>

      <PixelCard>
        <h3 className="mb-3 font-almendra text-lg text-[var(--rpg-text-primary)]">Deepest Floors This Week</h3>
        <LeaderboardTable
          entries={ranking.map(toLeaderboardEntry)}
          myRank={ownRank && toLeaderboardEntry(ownRank)}
          currentPlayerId={ownRank?.playerId ?? null}
          loading={false}
          lastRefreshedAt={null}
        />
      </PixelCard>
    </>
  );
}
