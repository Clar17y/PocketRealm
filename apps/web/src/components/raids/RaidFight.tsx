'use client';

import { useCallback, useEffect, useState } from 'react';
import { EXPEDITION_CONSTANTS } from '@pocketrealm/shared';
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
import { PixelCard } from '@/components/PixelCard';
import { CombatRoundLog, roomTypeBadge, RoomProgressBar, TemplateQuickSwitch } from '@/components/common/combat';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { DockedActionBar } from '@/components/common/DockedActionBar';
import { AttemptBadge, MemberList } from '@/components/guild/ExpeditionViews';
import { activateTemplate, getTemplates } from '@/lib/api/templates';
import { formatPercent } from '@/lib/format';
import { RaidScene } from './RaidScene';

export type RaidOrders = Omit<CompanionRaidOrders, keyof CompanionRaidPosition>;
export type RaidReport = Pick<CompanionRaidFight, 'outcome' | 'tokensAwarded'>;

interface RaidFightProps {
  raid: CompanionRaidData;
  /** What the last fight brought, if there was one since the page opened. */
  report: RaidReport | null;
  companions: CompanionData[];
  playerId: string | null;
  isBusy: boolean;
  onFight: (orders: RaidOrders) => void;
  onAbandon: () => void;
  /** From a raid that is over back to the choice of raids. */
  onLeave: () => void;
}

function getNews({ status, attempt, currentRoom, tokensEarned }: CompanionRaidData, report: RaidReport | null): string | null {
  if (status === 'completed') return `Victory! The raid brought you ${tokensEarned} tokens.`;
  if (status === 'failed') {
    return `Your party was defeated for the last time. ${tokensEarned > 0
      ? `You keep the ${tokensEarned} tokens from the rooms that you cleared.`
      : 'You have not cleared a room, so this raid stays open for you.'}`;
  }
  if (report?.outcome === 'cleared') {
    return `Room ${currentRoom} cleared for ${report.tokensAwarded} tokens. Everybody is on their feet again and has recovered a little.`;
  }
  if (report?.outcome === 'lost') {
    return `Your party was defeated. Attempt ${attempt} begins with everybody at full strength.`;
  }
  return null;
}

/** A raid that has begun, and its result once it is over. */
export function RaidFight({ raid, report, companions, playerId, isBusy, onFight, onAbandon, onLeave }: RaidFightProps) {
  const [chosenTargetId, setChosenTargetId] = useState<string | null>(null);
  const [healTargetId, setHealTargetId] = useState<string | null>(null);
  const [templates, setTemplates] = useState<CombatTemplateData[]>([]);
  const [isAskingToAbandon, setIsAskingToAbandon] = useState(false);

  const loadTemplates = useCallback(async () => {
    const { data } = await getTemplates();
    if (data) setTemplates(data.templates);
  }, []);
  useEffect(() => { void loadTemplates(); }, [loadTemplates]);

  const isOver = raid.status !== 'in_progress';
  const targetId = raid.mobs.some(({ id }) => id === chosenTargetId) ? chosenTargetId : null;
  const room = roomTypeBadge(raid.roomTypes[raid.currentRoom]);
  const news = getNews(raid, report);

  const fight = (mode: RaidOrders['mode']) => onFight({
    mode,
    ...(targetId && { targetMobId: targetId }),
    ...(healTargetId && { healTargetId }),
  });

  return (
    <>
      <PixelCard>
        <div className="mb-2 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--rpg-gold)]">
              {EXPEDITION_THEMES_BY_ID.get(raid.themeId)?.name ?? 'Raid'}
            </h2>
            <p className="text-xs" style={{ color: room.color }}>{room.label}</p>
          </div>
          <div className="text-right text-xs text-[var(--rpg-text-secondary)]">
            <AttemptBadge attemptNumber={raid.attempt} />
            <p>{raid.roundNumber > 0 ? `Round ${raid.roundNumber}` : `${raid.tokensEarned} tokens so far`}</p>
          </div>
        </div>
        {news && <p role="status" className="mb-2 text-sm text-[var(--rpg-text-primary)]">{news}</p>}
        {!isOver && <RoomProgressBar currentRoom={raid.currentRoom} totalRooms={raid.roomTypes.length} zeroIndexed />}
      </PixelCard>

      <RaidScene
        raid={raid}
        companions={companions}
        targetId={targetId}
        healTargetId={healTargetId}
        onSetTarget={isOver ? undefined : setChosenTargetId}
        onSetHealTarget={isOver ? undefined : setHealTargetId}
      />

      {!isOver && (
        <>
          <p className="text-xs text-[var(--rpg-text-secondary)]">
            Tap an enemy and everybody attacks it. Tap a member of your party and the heals go there.
          </p>
          <TemplateQuickSwitch
            templates={templates}
            activeTemplateId={templates.find(({ isActive }) => isActive)?.id ?? null}
            onActivate={(id) => void activateTemplate(id).then(loadTemplates)}
          />
        </>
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
          message={`The gold and the turns are gone, the tokens stay yours.${raid.currentRoom > 0
            ? ' You have cleared a room, so this raid only opens again a week after its start.'
            : ''}`}
          confirmLabel="Abandon"
          variant="danger"
          onConfirm={() => { setIsAskingToAbandon(false); onAbandon(); }}
          onCancel={() => setIsAskingToAbandon(false)}
        />
      )}

      <DockedActionBar className="flex gap-2">
        {isOver ? (
          <PixelButton onClick={onLeave} className="w-full">Back to the raids</PixelButton>
        ) : (
          <>
            <PixelButton variant="secondary" onClick={() => fight('round')} disabled={isBusy} className="flex-1">
              Fight one round
            </PixelButton>
            <PixelButton onClick={() => fight('room')} disabled={isBusy} className="flex-1">
              Fight the room
              {raid.roundNumber === 0 && (
                <span className="block text-xs">
                  {formatPercent(EXPEDITION_CONSTANTS.AUTO_RESOLVE_TOKEN_BONUS_PERCENT)} more tokens
                </span>
              )}
            </PixelButton>
          </>
        )}
      </DockedActionBar>
    </>
  );
}
