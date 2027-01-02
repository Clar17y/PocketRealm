'use client';

import { useEffect, useRef, useState } from 'react';
import type { LastCombatLogEntry, LastCombat } from '@/app/game/gameController.types';
import type { CombatActiveEvent } from '@/lib/api';
import { CombatLogEntry } from '@/components/combat/CombatLogEntry';
import { CombatRewardsSummary } from '@/components/combat/CombatRewardsSummary';
import { FightStage } from '@/components/combat/FightStage';
import { beatOfLogEntry, isPlayerMove, STAGE_FOE, warningAt } from '@/components/combat/fightStageUtils';
import { MoveImage } from '@/components/combat/MoveImage';
import { EventBadges } from '@/components/common/EventBadge';
import { PixelButton } from '@/components/PixelButton';
import { useDelayedValue } from '@/hooks/useDelayedValue';
import { CLEAR_OF_BARS, useFightInView } from '@/hooks/useFightInView';
import { screenBackgroundSrc } from '@/lib/assets';
import { cn } from '@/lib/utils';
import { formatCombatEffectDescription } from '@pocketrealm/shared/constants/combatEffectNames';
import { splitEncounterMobDisplayName } from '@pocketrealm/shared';
import type { WornGear } from '@pocketrealm/shared';

type Phase = 'playing' | 'finished-auto' | 'finished-manual';

/** At this speed the figures on the stage move at their normal pace. */
const NORMAL_SPEED_MS = 800;
/** So many numbers can still be rising at the highest speed. */
const SHOWN_BEATS = 10;
/** When an attack is the last line, it lands before the outcome appears. */
const LAST_ATTACK_MS = 700;

/** Any other outcome is a defeat. */
const OUTCOME_LABEL: Record<string, string> = { victory: 'Victory!', fled: 'Fled!', draw: 'Draw!' };

interface CombatPlaybackProps {
  mobDisplayName: string;
  mobImageSrc?: string;
  /** What the opponent wears, if it is another player. */
  opponentGear?: WornGear;
  /** Where they fight, in the arena unless told otherwise. */
  backgroundSrc?: string;
  outcome: string;
  playerMaxHp: number;
  playerStartHp: number;
  mobMaxHp: number;
  log: LastCombatLogEntry[];
  rewards?: LastCombat['rewards'];
  activeEvents?: CombatActiveEvent[];
  playerLabel?: string;
  playerStartStamina?: number;
  playerStartMana?: number;
  playerMaxStamina?: number;
  playerMaxMana?: number;
  opponentMaxStamina?: number;
  opponentMaxMana?: number;
  showOpponentResources?: boolean;
  defeatButtonLabel?: string;
  speedMs?: number;
  autoSkip?: boolean;
  onComplete: () => void;
  onSkip: () => void;
}

function isPlayerEvent({ effectType }: CombatActiveEvent): boolean {
  return effectType.startsWith('player_') || effectType === 'durability_shield';
}

function CombatEventBadges({ events }: { events: CombatActiveEvent[] }) {
  return (
    <EventBadges inline modifiers={events.map(({ title, effectType, effectValue }) => ({
      title, effectType, effectValue, isGlobal: false,
    }))} />
  );
}

/** What just happened, in one line. Empty until the first move. */
function ActionCaption({ entry }: { entry?: LastCombatLogEntry }) {
  if (!entry) return null;
  if (entry.action === 'regen') {
    return <span className="text-teal-400 italic">Resources regenerate</span>;
  }
  if (entry.action === 'announce') {
    return <span className="font-bold text-[var(--rpg-red-light)]">{entry.message}</span>;
  }
  const displayLabel = entry.actionName ?? entry.spellName;
  if (entry.effectsExpired && entry.effectsExpired.length > 0) {
    return <span className="text-[var(--rpg-text-secondary)] italic">
      {entry.effectsExpired.map(e => `${e.name} wore off`).join(', ')}
    </span>;
  }
  if (entry.wasExhausted) return <span className="text-[var(--rpg-text-secondary)] italic">Exhausted &rarr; Defend</span>;
  if (entry.action === 'potion') {
    const rt = entry.healResourceType;
    const color = rt === 'stamina' ? 'text-teal-400' : rt === 'mana' ? 'text-[var(--rpg-blue-light)]' : 'text-[var(--rpg-green-light)]';
    const label = rt === 'stamina' ? 'STA' : rt === 'mana' ? 'MP' : 'HP';
    return <span className={color}>{displayLabel ?? 'Potion'}: +{entry.healAmount} {label}</span>;
  }
  if (entry.isCritical) return <span className="text-[var(--rpg-gold)] font-bold">Critical Hit! <span className="font-pixel font-normal text-[12px]">{entry.damage}</span> dmg</span>;
  if (entry.damage && entry.damage > 0 && entry.healAmount && entry.healAmount > 0) {
    const rl = entry.healResourceType === 'stamina' ? 'STA' : entry.healResourceType === 'mana' ? 'MP' : 'HP';
    return <span className="text-[var(--rpg-text-primary)]">{displayLabel ? `${displayLabel}: ` : ''}<span className="font-pixel text-[12px] text-[var(--rpg-red-light)]">{entry.damage}</span> dmg, <span className="font-pixel text-[12px] text-[var(--rpg-green-light)]">+{entry.healAmount}</span> {rl}</span>;
  }
  if (entry.damage && entry.damage > 0) return <span className="text-[var(--rpg-red-light)]">{displayLabel ? `${displayLabel}: ` : ''}<span className="font-pixel text-[12px]">{entry.damage}</span> dmg</span>;
  if (entry.healAmount && entry.healAmount > 0) {
    const rt2 = entry.healResourceType;
    const c2 = rt2 === 'stamina' ? 'text-teal-400' : rt2 === 'mana' ? 'text-[var(--rpg-blue-light)]' : 'text-[var(--rpg-green-light)]';
    const l2 = rt2 === 'stamina' ? 'STA' : rt2 === 'mana' ? 'MP' : 'HP';
    return <span className={c2}>{displayLabel ? `${displayLabel}: ` : ''}<span className="font-pixel text-[12px]">+{entry.healAmount}</span> {l2}</span>;
  }
  if (entry.effectsApplied && entry.effectsApplied.length > 0) {
    return <span className="text-[var(--rpg-blue-light)]">
      {displayLabel} ({formatCombatEffectDescription(entry.effectsApplied[0])})
    </span>;
  }
  if (entry.roll && !entry.damage) return <span className="text-[var(--rpg-text-secondary)]">Miss!</span>;
  if (displayLabel) return <span className="text-[var(--rpg-blue-light)]">{displayLabel}</span>;
  return null;
}

export function CombatPlayback({
  mobDisplayName,
  mobImageSrc,
  opponentGear,
  backgroundSrc = screenBackgroundSrc('arena_fight'),
  outcome,
  playerMaxHp,
  playerStartHp,
  mobMaxHp,
  log,
  rewards,
  activeEvents,
  playerLabel = 'You',
  playerStartStamina,
  playerStartMana,
  playerMaxStamina = 100,
  playerMaxMana = 50,
  opponentMaxStamina = 100,
  opponentMaxMana = 50,
  showOpponentResources = false,
  defeatButtonLabel,
  speedMs = 800,
  autoSkip = false,
  onComplete,
  onSkip,
}: CombatPlaybackProps) {
  const [revealedCount, setRevealedCount] = useState(0);
  const [phase, setPhase] = useState<Phase>('playing');
  const { stageRef, resultRef } = useFightInView(phase, phase === 'finished-manual');

  // Promoted role (Elite / Mini-Boss) is encoded in the display name; surface it as a
  // glanceable pill and drop the role word from the name to avoid duplication.
  const { role: mobRole, name: mobNameWithoutRole } = splitEncounterMobDisplayName(mobDisplayName);

  const playbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const logScrollRef = useRef<HTMLDivElement>(null);

  // Ensure minimum 2s total playback so short fights don't flash by after API delay
  const effectiveSpeedMs = log.length > 0 ? Math.max(speedMs, 2000 / log.length) : speedMs;
  const pace = Math.min(1, effectiveSpeedMs / NORMAL_SPEED_MS);
  const isOver = useDelayedValue(revealedCount >= log.length, log.at(-1)?.roll === undefined ? 0 : LAST_ATTACK_MS * pace);

  // Auto-skip if the player has already seen this mob+prefix
  useEffect(() => {
    if (!autoSkip) return;
    setRevealedCount(log.length);
    if (outcome === 'victory') {
      setPhase('finished-auto');
      completeTimer.current = setTimeout(onComplete, 0);
    } else {
      setPhase('finished-manual');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Playback: reveal one entry at a time
  useEffect(() => {
    if (phase !== 'playing' || revealedCount >= log.length) return;

    playbackTimer.current = setTimeout(() => {
      setRevealedCount(prev => prev + 1);
    }, effectiveSpeedMs);

    return () => {
      if (playbackTimer.current) clearTimeout(playbackTimer.current);
    };
  }, [phase, revealedCount, log.length, effectiveSpeedMs]);

  // Transition to finished phase when all entries revealed
  useEffect(() => {
    if (phase !== 'playing' || !isOver) return;

    if (outcome === 'victory') {
      setPhase('finished-auto');
      completeTimer.current = setTimeout(onComplete, 1500);
    } else {
      setPhase('finished-manual');
    }
  }, [phase, isOver, outcome, onComplete]);

  // Auto-scroll combat log to bottom as entries are revealed
  useEffect(() => {
    if (logScrollRef.current) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [revealedCount]);

  // Cleanup all timers on unmount
  useEffect(() => {
    return () => {
      if (playbackTimer.current) clearTimeout(playbackTimer.current);
      if (completeTimer.current) clearTimeout(completeTimer.current);
    };
  }, []);

  // Don't render anything when auto-skipping victories — prevents a flash of HP bars
  if (autoSkip && phase === 'finished-auto') return null;

  // Derive current HP from the last revealed entry (damage is always visible immediately)
  const currentPlayerHp = revealedCount === 0
    ? playerStartHp
    : (log[revealedCount - 1].combatantAHpAfter ?? playerStartHp);
  const currentMobHp = revealedCount === 0
    ? mobMaxHp
    : (log[revealedCount - 1].combatantBHpAfter ?? mobMaxHp);

  // Stamina/mana only update on entries where that combatant is the actor
  // (or on regen entries which affect both), so resource costs appear exactly
  // when the action is revealed — not a round early/late.
  let currentStamina = playerStartStamina ?? playerMaxStamina;
  let currentMana = playerStartMana ?? playerMaxMana;
  let opponentStamina = opponentMaxStamina;
  let opponentMana = opponentMaxMana;
  let foundA = false;
  let foundB = false;
  for (let i = revealedCount - 1; i >= 0; i--) {
    const entry = log[i];
    const isRegen = entry.action === 'regen';
    if (!foundA && (entry.actor === 'combatantA' || isRegen)) {
      currentStamina = entry.combatantAStaminaAfter ?? playerMaxStamina;
      currentMana = entry.combatantAManaAfter ?? playerMaxMana;
      foundA = true;
    }
    if (!foundB && (entry.actor === 'combatantB' || isRegen)) {
      opponentStamina = entry.combatantBStaminaAfter ?? opponentMaxStamina;
      opponentMana = entry.combatantBManaAfter ?? opponentMaxMana;
      foundB = true;
    }
    if (foundA && foundB) break;
  }

  const firstBeat = Math.max(0, revealedCount - SHOWN_BEATS);
  const lastEntry = log[revealedCount - 1];
  const events = activeEvents ?? [];

  return (
    <div className="space-y-3">
      <div ref={stageRef} className={CLEAR_OF_BARS}>
        <FightStage
          backgroundSrc={backgroundSrc}
          hero={{
            name: playerLabel,
            hp: currentPlayerHp,
            maxHp: playerMaxHp,
            stamina: currentStamina,
            maxStamina: playerMaxStamina,
            mana: currentMana,
            maxMana: playerMaxMana,
            badges: <CombatEventBadges events={events.filter(isPlayerEvent)} />,
          }}
          foes={[{
            id: STAGE_FOE,
            name: mobNameWithoutRole,
            role: mobRole,
            imageSrc: mobImageSrc,
            gear: opponentGear,
            warning: phase === 'playing' ? warningAt(log, revealedCount - 1) : undefined,
            hp: currentMobHp,
            maxHp: mobMaxHp,
            ...(showOpponentResources && {
              stamina: opponentStamina,
              maxStamina: opponentMaxStamina,
              mana: opponentMana,
              maxMana: opponentMaxMana,
            }),
            badges: <CombatEventBadges events={events.filter(e => e.appliedToThisMob && !isPlayerEvent(e))} />,
          }]}
          beats={log.slice(firstBeat, revealedCount).map((_, i) => beatOfLogEntry(log, firstBeat + i))}
          pace={pace}
          caption={phase === 'playing' ? (
            <>
              {lastEntry?.actionId && isPlayerMove(lastEntry.actionId) && (
                <MoveImage
                  actionId={lastEntry.actionId}
                  gear={lastEntry.actor === 'combatantB' ? opponentGear : undefined}
                  className="size-8"
                />
              )}
              <ActionCaption entry={lastEntry} />
            </>
          ) : (
            <span className={cn(
              'font-almendra text-2xl font-bold',
              outcome in OUTCOME_LABEL ? 'text-[var(--rpg-gold)]' : 'text-[var(--rpg-red-light)]',
            )}>
              {OUTCOME_LABEL[outcome] ?? 'Defeated!'}
            </span>
          )}
        />
      </div>

      {phase !== 'playing' && outcome === 'victory' && rewards && (
        <div className="rpg-victory-pulse rounded-lg p-3 text-center">
          <CombatRewardsSummary rewards={rewards} outcome={outcome} />
        </div>
      )}

      {phase === 'finished-manual' && (
        <div ref={resultRef} className={cn('text-center', CLEAR_OF_BARS)}>
          <PixelButton
            variant={outcome === 'defeat' ? 'danger' : 'secondary'}
            onClick={onComplete}
          >
            {outcome === 'defeat' ? (defeatButtonLabel ?? 'Return to Town') : 'Continue'}
          </PixelButton>
        </div>
      )}

      {/* Skip button */}
      {phase === 'playing' && (
        <div className="text-center">
          <button
            className="text-xs text-[var(--rpg-text-secondary)] hover:text-[var(--rpg-text-primary)] underline"
            onClick={onSkip}
          >
            Skip
          </button>
        </div>
      )}

      {/* Combat log (revealed entries) */}
      <div ref={logScrollRef} className="max-h-40 overflow-y-auto space-y-0.5 border-t border-[var(--rpg-border)] pt-2">
        {log.slice(0, revealedCount).filter(e => e.action !== 'regen').map((entry, idx) => (
          <CombatLogEntry
            key={idx}
            entry={entry}
            playerMaxHp={playerMaxHp}
            mobMaxHp={mobMaxHp}
            showDetailedBreakdown={false}
            playerLabel={playerLabel}
            opponentLabel={mobDisplayName}
          />
        ))}
      </div>
    </div>
  );
}
