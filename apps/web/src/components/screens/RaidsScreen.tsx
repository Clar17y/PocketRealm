'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CompanionRaidData, CompanionRaidOverview, StateUpdates } from '@pocketrealm/shared';
import { PixelCard } from '@/components/PixelCard';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { FirstVisitHowTo } from '@/components/common/FirstVisitHowTo';
import { SkeletonCard } from '@/components/common/LoadingSkeleton';
import { ScreenContainer } from '@/components/common/ScreenContainer';
import { ExpeditionShopTab } from '@/components/guild/ExpeditionShopTab';
import { RaidFight, type RaidOrders, type RaidReport } from '@/components/raids/RaidFight';
import { RaidLobby } from '@/components/raids/RaidLobby';
import { useRaidPlayback } from '@/components/raids/useRaidPlayback';
import { useAsyncAction } from '@/hooks/useAsyncAction';
import type { ApiResponse } from '@/lib/api/core';
import { abandonCompanionRaid, fightCompanionRaid, getCompanionRaids, startCompanionRaid } from '@/lib/api/raids';
import type { ExpeditionContext } from '@/lib/assets';

const TABS = [
  { id: 'raid', label: 'Raid' },
  { id: 'shop', label: 'Token Shop' },
] as const;

interface RaidsScreenProps {
  playerId: string | null;
  characterLevel: number;
  gold: number;
  turns: number;
  isRecovering: boolean;
  onTurnsChange: (turns: number) => void;
  onStateUpdates: (updates: StateUpdates) => void;
  onItemPurchased: () => void;
  /** Tells the page which background to show. */
  onSceneChange: (scene: ExpeditionContext | null) => void;
}

export function RaidsScreen({
  playerId, characterLevel, gold, turns, isRecovering, onTurnsChange, onStateUpdates, onItemPurchased, onSceneChange,
}: RaidsScreenProps) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('raid');
  const [overview, setOverview] = useState<CompanionRaidOverview | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [chosenThemeId, setChosenThemeId] = useState<string | null>(null);
  const [hiredIds, setHiredIds] = useState<string[]>([]);
  const [raid, setRaid] = useState<CompanionRaidData | null>(null);
  const [report, setReport] = useState<RaidReport | null>(null);
  const playback = useRaidPlayback();
  const { reset: resetPlayback } = playback;
  const { run: runLoad, error: loadError } = useAsyncAction();
  const { run: runAction, loading: isBusy, error: actionError } = useAsyncAction();

  const loadRaids = useCallback(() => runLoad(async () => {
    const response = await getCompanionRaids();
    setIsMissing(response.error?.code === 'UNKNOWN_ROUTE');
    return response;
  }, (data) => {
    setOverview(data);
    setRaid(data.raid);
    setReport(null);
    resetPlayback();
  }), [runLoad, resetPlayback]);

  useEffect(() => { void loadRaids(); }, [loadRaids]);

  const act = <T,>(request: () => Promise<ApiResponse<T>>, onSuccess: (data: T) => void) => void runAction(async () => {
    const response = await request();
    // Another tab may have played on, or an answer got lost. The server knows where the raid stands.
    if (response.error) void loadRaids();
    return response;
  }, onSuccess);

  const openThemes = overview?.themes.filter(({ opensAt }) => opensAt === null) ?? [];
  const themeId = (openThemes.find(({ id }) => id === chosenThemeId) ?? openThemes[0])?.id;

  const shownRaid = playback.moment ?? raid;
  const sceneTheme = shownRaid?.themeId ?? themeId;
  const isBossRoom = shownRaid?.roomTypes[shownRaid.currentRoom] === 'final_boss';
  useEffect(() => {
    if (!sceneTheme) return;
    onSceneChange({ theme: sceneTheme, isBossRoom });
    return () => onSceneChange(null);
  }, [sceneTheme, isBossRoom, onSceneChange]);

  const handleStart = () => {
    if (!themeId) return;
    act(() => startCompanionRaid(themeId, hiredIds), (data) => {
      setRaid(data.raid);
      setReport(null);
      onTurnsChange(data.turns.currentTurns);
      onStateUpdates(data.stateUpdates);
    });
  };

  const handleFight = (orders: RaidOrders) => {
    if (!raid) return;
    const { id, attempt, currentRoom, roundNumber } = raid;
    act(() => fightCompanionRaid({ id, attempt, currentRoom, roundNumber, ...orders }), (data) => {
      playback.play(raid, data);
      setRaid(data.raid);
      setReport(data);
      onStateUpdates(data.stateUpdates);
    });
  };

  const handleAbandon = () => {
    if (!raid) return;
    act(() => abandonCompanionRaid(raid.id), () => void loadRaids());
  };

  if (isMissing) {
    return (
      <ScreenContainer>
        <PixelCard>
          <h2 className="mb-1 text-sm font-bold text-[var(--rpg-text-primary)]">No raids here yet</h2>
          <p className="text-sm text-[var(--rpg-text-secondary)]">
            This backend does not know raids for one player yet. Choose another one at the top of the page.
            Your character is the same on all of them.
          </p>
        </PixelCard>
      </ScreenContainer>
    );
  }

  const error = actionError ?? loadError;
  let content = <SkeletonCard count={3} />;
  if (tab === 'shop') {
    content = <ExpeditionShopTab onPurchased={onItemPurchased} />;
  } else if (shownRaid && overview) {
    content = (
      <RaidFight
        raid={shownRaid}
        report={report}
        playback={playback}
        companions={overview.companions}
        playerId={playerId}
        isBusy={isBusy}
        onFight={handleFight}
        onAbandon={handleAbandon}
        onLeave={() => void loadRaids()}
      />
    );
  } else if (overview) {
    content = (
      <RaidLobby
        overview={overview}
        themeId={themeId}
        hiredIds={hiredIds}
        characterLevel={characterLevel}
        gold={gold}
        turns={turns}
        isRecovering={isRecovering}
        isBusy={isBusy}
        onSelectTheme={setChosenThemeId}
        onHire={setHiredIds}
        onStart={handleStart}
      />
    );
  }

  return (
    <ScreenContainer spacing="y-3" bottomInset>
      <FirstVisitHowTo
        storageKey="howto_raids"
        title="Raids for One Player"
        sections={[
          {
            heading: 'Hire companions',
            text: 'Up to four companions fight at your side for gold, for one raid. A tank draws the attacks, a healer keeps everybody standing, the others bring damage. You yourself fight with your gear and your active template.',
          },
          {
            heading: 'Fight at your own pace',
            text: 'Go round by round and choose whom everybody attacks and who gets the heals. Or fight a room in one go for more tokens. You can leave at any time and go on later.',
          },
          {
            heading: 'After a defeat',
            text: 'The same room begins again with everybody at full strength. The third defeat ends the raid. Your tokens stay yours.',
          },
          {
            heading: 'Tokens',
            text: 'They buy equipment whose set bonuses count in raids. All four raids together pay about as many as one guild expedition. Once you have cleared a room, the same raid opens again a week after you started it.',
          },
        ]}
      />

      <div className="flex gap-1">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => setTab(id)}
            className={`rounded px-3 py-1 text-xs ${tab === id
              ? 'bg-[var(--rpg-gold)]/20 font-bold text-[var(--rpg-gold)]'
              : 'text-[var(--rpg-text-secondary)] hover:text-[var(--rpg-text-primary)]'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} />}
      {content}
    </ScreenContainer>
  );
}
