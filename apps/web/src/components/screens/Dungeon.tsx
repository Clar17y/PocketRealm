'use client';

import { DUNGEON_CONSTANTS } from '@pocketrealm/shared';
import type { HpState } from '@/app/game/gameController.types';
import { KnockoutBanner } from '@/components/KnockoutBanner';
import { PixelCard } from '@/components/PixelCard';
import { ANNOUNCED_ATTACKS_HOW_TO } from '@/components/combat/announcedAttacks.constants';
import { TEMPLATE_BONUS } from '@/components/combat/templateBonus.constants';
import { FirstVisitHowTo } from '@/components/common/FirstVisitHowTo';
import { SkeletonCard } from '@/components/common/LoadingSkeleton';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { DungeonEntrance } from '@/components/dungeon/DungeonEntrance';
import { DungeonRun } from '@/components/dungeon/DungeonRun';
import type { DungeonRunProps } from '@/components/dungeon/DungeonRun';
import { useDungeon } from '@/components/dungeon/useDungeon';
import type { UseDungeonOptions } from '@/components/dungeon/useDungeon';

interface DungeonProps extends Omit<DungeonRunProps, 'dungeon' | 'isRecovering'>, UseDungeonOptions {
  /** The player's health outside the dungeon */
  hpState: Pick<HpState, 'isRecovering' | 'recoveryCost'>;
  onNavigateToRest: () => void;
}

const { ELITE_FLOOR_INTERVAL, MINI_BOSS_FLOOR_INTERVAL, DEFEAT_LOOT_LOSS_PERCENT } = DUNGEON_CONSTANTS;

const HOW_TO = [
  {
    heading: 'A New Dungeon Every Week',
    text: 'Everybody meets the same monsters on the same floors until Monday. You can go in as often as you like. Your deepest floor of the week counts for the ranking.',
  },
  {
    heading: 'Deeper Is Harder',
    text: `The monsters match your level and get stronger with every floor. An elite waits on every ${ELITE_FLOOR_INTERVAL}th floor, and a mini-boss on every ${MINI_BOSS_FLOOR_INTERVAL}th.`,
  },
  {
    heading: 'Take a Bonus or Leave',
    text: `After each floor you rest a little and choose one of three bonuses for the rest of your run. Or you leave with all of your loot. A defeat costs ${DEFEAT_LOOT_LOSS_PERCENT}% of it.`,
  },
  {
    heading: 'By Template or by Hand',
    text: `If your template fights alone, the floor pays ${TEMPLATE_BONUS}. Round by round you see its next move and can replace it, or tap the monster you want to hit.`,
  },
  ANNOUNCED_ATTACKS_HOW_TO,
  {
    heading: 'What Happens Here Stays Here',
    text: 'You go in rested, and nothing in the dungeon costs you health outside. Turns, potions and the wear on your gear are real.',
  },
];

export function Dungeon({ hpState, onNavigateToRest, onSideEffects, setError, ...props }: DungeonProps) {
  const dungeon = useDungeon({ onSideEffects, onPendingLoot: props.onPendingLoot, setError });
  const { overview, isClosed, run, endedRun, stage } = dungeon;
  const { isRecovering, recoveryCost } = hpState;

  if (isClosed) {
    return (
      <ScreenContainer>
        <PixelCard className="text-sm text-[var(--rpg-text-primary)]">
          The Endless Dungeon is not open on this backend yet. Choose TypeScript at the top of the page: your character
          is the same there.
        </PixelCard>
      </ScreenContainer>
    );
  }
  if (!overview) return <SkeletonCard count={2} />;

  return (
    <ScreenContainer bottomInset={run !== null && run.state !== 'choosing'}>
      <FirstVisitHowTo storageKey="howto_dungeon" title="Endless Dungeon" sections={HOW_TO} />
      {isRecovering && (
        <KnockoutBanner action="fighting" recoveryCost={recoveryCost} onClick={onNavigateToRest} />
      )}
      {run && run.week !== overview.week && (
        <PixelCard className="text-sm text-[var(--rpg-text-primary)]">
          A new dungeon has opened. Your run goes on in the old one and counts for its ranking.
        </PixelCard>
      )}
      {run || endedRun ? (
        <DungeonRun key={stage?.floor ?? 'choice'} dungeon={dungeon} isRecovering={isRecovering} {...props} />
      ) : (
        <DungeonEntrance
          overview={overview}
          disabled={dungeon.isBusy || props.isOffline || isRecovering}
          onEnter={() => void dungeon.enter()}
        />
      )}
    </ScreenContainer>
  );
}
