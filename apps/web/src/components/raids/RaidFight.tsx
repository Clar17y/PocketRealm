'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  CombatTemplateData,
  CompanionData,
  CompanionRaidData,
  CompanionRaidFight,
  CompanionRaidOrders,
  CompanionRaidPosition,
} from '@pocketrealm/shared';
import { EXPEDITION_THEMES_BY_ID } from '@pocketrealm/shared/constants/expeditionDefinitions';
import { PixelButton } from '@/components/PixelButton';
import { AnnouncedAttacks } from '@/components/combat/RoundCaption';
import { CombatRoundLog, roomTypeBadge, TemplateQuickSwitch } from '@/components/common/combat';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { DockedActionBar } from '@/components/common/DockedActionBar';
import { AttemptBadge, MemberList } from '@/components/guild/ExpeditionViews';
import { CLEAR_OF_BARS, useFightInView } from '@/hooks/useFightInView';
import { activateTemplate, getTemplates } from '@/lib/api/templates';
import { RaidStage } from './RaidStage';
import type { RaidPlayback } from './useRaidPlayback';

export type RaidOrders = Omit<CompanionRaidOrders, keyof CompanionRaidPosition>;
export type RaidReport = Pick<CompanionRaidFight, 'outcome' | 'tokensAwarded'>;

interface RaidFightProps {
  /** As the stage shows it */
  raid: CompanionRaidData;
  /** What the last fight brought, if there was one since the page opened. */
  report: RaidReport | null;
  playback: RaidPlayback;
  companions: CompanionData[];
  playerId: string | null;
  isBusy: boolean;
  onFight: (orders: RaidOrders) => void;
  onAbandon: () => void;
  /** From a raid that is over back to the choice of raids. */
  onLeave: () => void;
}

const HINT = 'Tap the enemy that everybody attacks, and the member who gets the heals.';

const countTokens = (count: number) => `${count} ${count === 1 ? 'token' : 'tokens'}`;

function getNews({ status, attempt, currentRoom, tokensEarned }: CompanionRaidData, report: RaidReport | null): string | null {
  if (status === 'completed') return `Victory! The raid brought you ${countTokens(tokensEarned)}.`;
  if (status === 'failed') {
    return `Your party was defeated for the last time. ${tokensEarned > 0
      ? `You keep the ${countTokens(tokensEarned)} from the rooms that you cleared.`
      : 'You have not cleared a room, so this raid stays open for you.'}`;
  }
  if (report?.outcome === 'cleared') {
    return `Room ${currentRoom} cleared for ${countTokens(report.tokensAwarded)}. Everybody is on their feet again and has recovered a little.`;
  }
  if (report?.outcome === 'lost') {
    return `Your party was defeated. Attempt ${attempt} begins with everybody at full strength.`;
  }
  return null;
}

/** A raid that has begun, and its result once it is over. */
export function RaidFight({
  raid, report, playback, companions, playerId, isBusy, onFight, onAbandon, onLeave,
}: RaidFightProps) {
  const [chosenTargetId, setChosenTargetId] = useState<string | null>(null);
  const [healTargetId, setHealTargetId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<CombatTemplateData[]>([]);
  const [isAskingToAbandon, setIsAskingToAbandon] = useState(false);

  const loadTemplates = useCallback(async () => {
    const { data } = await getTemplates();
    if (data) setTemplates(data.templates);
  }, []);
  useEffect(() => { void loadTemplates(); }, [loadTemplates]);

  const { attempt, currentRoom, roundNumber, roomTypes, mobs } = raid;
  const isOver = raid.status !== 'in_progress';
  /** The room is decided, and only the last rounds still have to be seen. */
  const isRoomPlaying = playback.isPlaying && playback.isDecided;
  const canChoose = !isOver && !isRoomPlaying;
  const { stageRef } = useFightInView([attempt, currentRoom, roundNumber].join(), false);

  const standing = mobs.filter(({ hp }) => hp > 0);
  const targetId = standing.some(({ id }) => id === chosenTargetId) ? chosenTargetId : null;
  const warnings = roundNumber > 0
    ? raid.roundLogs.at(-1)?.telegraphs.filter(({ mobId }) => standing.some(({ id }) => id === mobId)) ?? []
    : [];
  const room = roomTypeBadge(roomTypes[currentRoom]);

  const fight = (mode: RaidOrders['mode']) => {
    playback.skip();
    onFight({ mode, ...(targetId && { targetMobId: targetId }), ...(healTargetId && { healTargetId }) });
  };

  let message = getNews(raid, report);
  if (isRoomPlaying) message = `Round ${roundNumber} of ${playback.lastRound}`;
  else if (!message && warnings.length === 0) message = HINT;

  return (
    <>
      <div ref={stageRef} className={CLEAR_OF_BARS}>
        <RaidStage
          key={`${attempt}-${currentRoom}`}
          raid={raid}
          companions={companions}
          isPlayed={playback.moment !== undefined}
          pace={playback.pace}
          warnings={warnings}
          targetId={targetId}
          healTargetId={healTargetId}
          onSetTarget={canChoose ? setChosenTargetId : undefined}
          onSetHealTarget={canChoose ? setHealTargetId : undefined}
          header={
            <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-2 text-xs text-[var(--rpg-text-secondary)]">
              <h2 className="font-pixel text-sm text-[var(--rpg-gold)]">
                {EXPEDITION_THEMES_BY_ID.get(raid.themeId)?.name ?? 'Raid'}
              </h2>
              <p className="text-right text-[var(--rpg-text-primary)]">Room {currentRoom + 1} / {roomTypes.length}</p>
              <p style={{ color: room.color }}>{room.label}</p>
              <div className="flex justify-end gap-2">
                <AttemptBadge attemptNumber={attempt} />
                <p>{roundNumber > 0 ? `Round ${roundNumber}` : `${countTokens(raid.tokensEarned)} so far`}</p>
              </div>
            </div>
          }
          caption={
            // On a phone, the button of the chat lies over the right end.
            <div className="text-balance px-9">
              {message}
              <AnnouncedAttacks telegraphs={warnings} />
            </div>
          }
        />
      </div>

      {!isOver && (
        <TemplateQuickSwitch
          templates={templates}
          activeTemplateId={templates.find(({ isActive }) => isActive)?.id ?? null}
          onActivate={(id) => void activateTemplate(id).then(loadTemplates)}
        />
      )}

      <CombatRoundLog roundLogs={raid.roundLogs} playerId={playerId} />
      <MemberList members={raid.party} playerId={playerId} showResources />

      {!isOver && (
        <button
          type="button"
          onClick={() => setIsAskingToAbandon(true)}
          className="text-xs text-[var(--rpg-text-secondary)] underline hover:text-[var(--rpg-text-primary)]"
        >
          Abandon this raid
        </button>
      )}

      {isAskingToAbandon && (
        <ConfirmModal
          title="Abandon Raid?"
          message={`The gold and the turns are gone, the tokens stay yours.${currentRoom > 0
            ? ' You have cleared a room, so this raid only opens again a week after its start.'
            : ''}`}
          confirmLabel="Abandon"
          variant="danger"
          onConfirm={() => { setIsAskingToAbandon(false); onAbandon(); }}
          onCancel={() => setIsAskingToAbandon(false)}
        />
      )}

      <DockedActionBar className="flex gap-2">
        {isOver && <PixelButton onClick={onLeave} className="w-full">Back to the raids</PixelButton>}
        {isRoomPlaying && <PixelButton variant="secondary" onClick={playback.skip} className="w-full">Skip</PixelButton>}
        {canChoose && (
          <>
            <PixelButton variant="secondary" onClick={() => fight('round')} disabled={isBusy} className="flex-1">
              Fight one round
            </PixelButton>
            <PixelButton onClick={() => fight('room')} disabled={isBusy} className="flex-1">
              Fight the room
              {roundNumber === 0 && <span className="block text-xs">for more tokens</span>}
            </PixelButton>
          </>
        )}
      </DockedActionBar>
    </>
  );
}
