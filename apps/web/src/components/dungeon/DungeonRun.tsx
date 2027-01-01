'use client';

import { useEffect, useRef, useState } from 'react';
import { getDungeonLootLoss } from '@pocketrealm/game-engine';
import { ENCOUNTER_SITE_CONSTANTS } from '@pocketrealm/shared';
import type { CombatTemplateData, DungeonRunView } from '@pocketrealm/shared';
import { PixelButton } from '@/components/PixelButton';
import { MoveBar } from '@/components/combat/MoveBar';
import { CombatRoundLog, TemplateQuickSwitch } from '@/components/common/combat';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { CopyButton } from '@/components/common/CopyButton';
import { DockedActionBar } from '@/components/common/DockedActionBar';
import { CLEAR_OF_BARS, useFightInView } from '@/hooks/useFightInView';
import { useRoundPlayback } from '@/hooks/useRoundPlayback';
import { formatEncounterSiteShareText } from '@/lib/combatShare';
import { DungeonBag } from './DungeonBag';
import { DungeonChoice } from './DungeonChoice';
import { DungeonEnd } from './DungeonEnd';
import { DungeonStage } from './DungeonStage';
import type { DungeonControls, StagedFloor } from './useDungeon';

const ROUND_MS = 1200;
/** What a floor pays on top if the template wins it alone */
export const TEMPLATE_BONUS = `${Math.round((ENCOUNTER_SITE_CONSTANTS.AUTO_RESOLVE_DROP_MULTIPLIER - 1) * 100)}% more loot`;

export interface DungeonRunProps {
  dungeon: DungeonControls;
  turns: number;
  isOffline: boolean;
  /** Knocked out outside the dungeon. Then no fight can begin. */
  isRecovering: boolean;
  templates: CombatTemplateData[];
  /** Moves from the skill tree */
  unlockedActions: string[];
  onActivateTemplate: (templateId: string) => Promise<void>;
  /** Lets the player choose what to keep of loot that has no room in the backpack. */
  onPendingLoot: (sessionId: string) => void;
}

/** A floor of a run, from the first look at its monsters until the player goes on. */
export function DungeonRun({
  dungeon, turns, isOffline, isRecovering, templates, unlockedActions, onActivateTemplate, onPendingLoot,
}: DungeonRunProps) {
  const { stage, run, endedRun } = dungeon;
  // Attacks announced before the first round get a moment of their own.
  const opening = stage && stage.telegraphs.length > 0 ? 1 : 0;
  const { shown, isPlaying, skip } = useRoundPlayback(opening + (stage?.rounds.length ?? 0), ROUND_MS);
  const shownRounds = shown - opening;
  const [targetId, setTargetId] = useState<string | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);

  const isFightOver = Boolean(stage?.result);
  const { stageRef, resultRef } = useFightInView(run?.state ?? 'over', isFightOver && !isPlaying);
  usePendingLootAfter(isPlaying, endedRun?.payout.pendingLootSessionId ?? null, onPendingLoot);

  const disabled = isOffline || dungeon.isBusy;
  const turnCost = run?.nextFloor.turnCost ?? 0;
  const cannotBegin = disabled || isRecovering || turns < turnCost;
  const fight = run?.fight;
  const lastRound = fight?.rounds.at(-1);
  const target = stage && findTarget(stage, targetId);
  const hint = {
    ready: `This floor costs ${turnCost} turns.`,
    fighting: fight
      ? 'Tap a monster to target it.'
      : 'This fight began on another PocketRealm website. Finish it there, or run away.',
    choosing: '',
  }[run?.state ?? 'choosing'];

  return (
    <>
      {stage && (
        <div ref={stageRef} className={CLEAR_OF_BARS}>
          <DungeonStage
            stage={stage}
            shownRounds={shownRounds}
            hint={hint}
            targetId={target?.mobId}
            onSetTarget={fight && !disabled ? setTargetId : undefined}
          />
        </div>
      )}
      {isFightOver && isPlaying && (
        <div className="text-center">
          <PixelButton size="sm" variant="secondary" onClick={skip}>Skip</PixelButton>
        </div>
      )}

      {run?.state === 'ready' && (
        <DockedActionBar className="flex gap-2">
          <PixelButton
            variant="secondary"
            className="flex-1 leading-tight"
            onClick={() => void dungeon.startFight()}
            disabled={cannotBegin}
          >
            Round by Round
            <span className="block text-xs font-normal">Replace any move</span>
          </PixelButton>
          <PixelButton className="flex-1 leading-tight" onClick={() => void dungeon.finishFight()} disabled={cannotBegin}>
            Auto-Resolve
            <span className="block text-xs font-normal">{TEMPLATE_BONUS}</span>
          </PixelButton>
        </DockedActionBar>
      )}

      {run && fight && (
        <DockedActionBar>
          <MoveBar
            unlockedActions={unlockedActions}
            next={fight.nextAction}
            stamina={run.player.stamina}
            mana={run.player.mana}
            activeEffects={lastRound?.playerState.activeEffects ?? []}
            potions={fight.potions}
            telegraphs={lastRound?.log.telegraphs ?? fight.telegraphs}
            disabled={disabled}
            onPlay={(action) => {
              skip();
              void dungeon.playRound({ action, targetMobSlot: target?.slot });
            }}
            onAutoResolve={() => {
              skip();
              void dungeon.finishFight();
            }}
          />
        </DockedActionBar>
      )}

      {run && run.state !== 'choosing' && (
        <div className="space-y-3 text-xs text-[var(--rpg-text-secondary)]">
          {fight && (
            <p>
              {fight.byHand
                ? 'You fight by hand, so this floor pays its ordinary loot.'
                : `Your template still earns ${TEMPLATE_BONUS}. A move, a target or another template gives that up.`}
            </p>
          )}
          {run.state === 'ready' && turns < turnCost && (
            <p className="text-sm text-[var(--rpg-red-light)]">
              You have {turns} turns, and this floor costs {turnCost}. Your run waits for you here.
            </p>
          )}
          <TemplateQuickSwitch
            templates={templates}
            activeTemplateId={templates.find(({ isActive }) => isActive)?.id ?? templates[0]?.id ?? null}
            onActivate={async (templateId) => {
              await onActivateTemplate(templateId);
              // The next move comes from the new template.
              await dungeon.reload();
            }}
            disabled={disabled}
          />
          <button
            type="button"
            onClick={() => setIsLeaving(true)}
            disabled={disabled}
            className="underline hover:text-[var(--rpg-text-primary)] disabled:opacity-50"
          >
            {run.state === 'ready' ? 'Leave the dungeon' : 'Run away'}
          </button>
        </div>
      )}

      {run?.state === 'choosing' && !isPlaying && (
        <div ref={resultRef} className={`space-y-4 ${CLEAR_OF_BARS}`}>
          <DungeonChoice
            run={run}
            result={stage?.result ?? null}
            disabled={disabled}
            onTake={(bonusId) => void dungeon.takeBonus(bonusId)}
            onLeave={() => setIsLeaving(true)}
          />
        </div>
      )}

      {endedRun && !isPlaying && (
        <div ref={resultRef} className={CLEAR_OF_BARS}>
          <DungeonEnd run={endedRun} disabled={disabled} onClose={() => void dungeon.closeRun()} />
        </div>
      )}

      {run && !(isFightOver && isPlaying) && <DungeonBag bonuses={run.bonuses} loot={run.loot} />}

      {stage && shownRounds > 0 && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <CopyButton text={formatShareText(stage)} disabled={isFightOver && isPlaying} />
          </div>
          <CombatRoundLog roundLogs={stage.rounds.slice(0, shownRounds).map(({ log }) => log)} playerId="self" />
        </div>
      )}

      {run && isLeaving && (
        <ConfirmModal
          {...askToLeave(run)}
          onConfirm={() => {
            setIsLeaving(false);
            void dungeon.leave();
          }}
          onCancel={() => setIsLeaving(false)}
        />
      )}
    </>
  );
}

/** The monster that the player has picked, as long as it lives */
function findTarget({ mobs, rounds }: StagedFloor, targetId: string | null) {
  const hasFallen = (slot: number) => rounds.at(-1)?.mobStates.some((mob) => mob.slot === slot && !mob.alive);
  return mobs.find(({ mobId, slot }) => mobId === targetId && !hasFallen(slot));
}

function askToLeave({ state, bonuses, loot }: DungeonRunView) {
  if (state === 'fighting') {
    return {
      title: 'Run away?',
      message: `Your run ends here. Like a defeat, it costs ${getDungeonLootLoss(bonuses)}% of your loot.`,
      confirmLabel: 'Run Away',
      cancelLabel: 'Keep Fighting',
      variant: 'danger' as const,
    };
  }
  return {
    title: 'Leave the dungeon?',
    message: `Your run ends here. ${loot.length > 0 ? 'You take all of your loot home.' : 'You have found nothing yet.'}`,
    confirmLabel: 'Leave',
    cancelLabel: 'Stay',
  };
}

function formatShareText({ floor, rounds, result }: StagedFloor): string {
  const outcomes = { ongoing: 'In Progress', cleared: 'Victory', defeated: 'Defeat' };
  const skillXpGrants = result?.skillXpGrants ?? [];
  return formatEncounterSiteShareText({
    outcome: outcomes[result?.outcome ?? 'ongoing'],
    siteName: 'Endless Dungeon',
    floor,
    rounds,
    rewards: {
      xp: skillXpGrants.reduce((sum, { xpAfterEfficiency }) => sum + xpAfterEfficiency, 0),
      skillXpGrants,
      loot: result?.found.map(({ itemTemplateId, name, quantity }) => ({ itemTemplateId, itemName: name, quantity })),
    },
  });
}

/** Waits for the end of the playback. Before it, the choice would give away how the fight ends. */
function usePendingLootAfter(isPlaying: boolean, sessionId: string | null, onPendingLoot: (sessionId: string) => void) {
  const open = useRef(onPendingLoot);
  useEffect(() => {
    open.current = onPendingLoot;
  });
  useEffect(() => {
    if (!isPlaying || !sessionId) return;
    // Also when the player goes to another screen in the meantime.
    return () => open.current(sessionId);
  }, [isPlaying, sessionId]);
}
