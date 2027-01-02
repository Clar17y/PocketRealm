'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { BossActiveEffect, EncounterMobRole, WornGear } from '@pocketrealm/shared';
import { HpBar, MobRolePill } from '@/components/common/combat';
import { useDelayedValue } from '@/hooks/useDelayedValue';
import { cn } from '@/lib/utils';
import { lookOf } from './animations/looks';
import { afterRun, play } from './figureMotion';
import { damageLandsAt, STAGE_HERO, timeBeat } from './fightStageUtils';
import type { StageBeat, StageMove, StageWarning, TimedBeat } from './fightStageUtils';
import { useHeroGear } from './HeroFigure';
import { StageEffects } from './StageEffects';
import { MIN_FLASH_PACE, StageFigure } from './StageFigure';

export interface StageFighter {
  name: string;
  hp: number;
  maxHp: number;
  /** Stamina and mana are only drawn when their maximum is given. */
  stamina?: number;
  maxStamina?: number;
  mana?: number;
  maxMana?: number;
  effects?: BossActiveEffect[];
  badges?: ReactNode;
}

export interface StageFoe extends StageFighter {
  id: string;
  role?: EncounterMobRole | null;
  /** A monster has a picture, another player is drawn in what they wear. */
  imageSrc?: string;
  gear?: WornGear;
  warning?: StageWarning;
}

export interface FightStageProps {
  backgroundSrc?: string;
  hero: StageFighter;
  foes: StageFoe[];
  /** Stands opposite the hero once there are no opponents any more. */
  prize?: ReactNode;
  /** The latest moves, the newest last. Older ones only let their numbers finish rising. */
  beats: StageBeat[];
  /** Below 1 the figures move faster, for a quick playback. */
  pace?: number;
  header?: ReactNode;
  caption?: ReactNode;
  targetId?: string | null;
  onSetTarget?: (foeId: string | null) => void;
}

/** Each of two opponents may fill its half of the stage up to the edge, so that nothing of a wide monster is cut off. */
const DUEL_SIZE = 'aspect-square w-48 max-w-[calc(100%_+_1.5rem)]';

function StagePlate({ fighter, role }: { fighter: StageFighter; role?: EncounterMobRole | null }) {
  const { name, hp, maxHp, stamina = 0, maxStamina = 0, mana = 0, maxMana = 0, badges } = fighter;
  return (
    <div className="w-full space-y-1 text-left">
      <div className="flex flex-wrap items-center gap-1 text-sm font-semibold leading-tight text-[var(--rpg-text-primary)] [text-shadow:0_1px_0_#000,0_0_4px_#000]">
        {name}
        <MobRolePill role={role} />
        {badges}
      </div>
      <HpBar
        current={Math.max(0, hp)}
        max={maxHp}
        label="HP"
        color={hp <= maxHp * 0.25 ? 'var(--rpg-red)' : 'var(--rpg-green-light)'}
      />
      {maxStamina > 0 && <HpBar current={stamina} max={maxStamina} label="STA" color="var(--color-teal-500)" />}
      {maxMana > 0 && <HpBar current={mana} max={maxMana} label="MP" color="var(--rpg-blue-light)" />}
    </div>
  );
}

interface StageOpponentProps {
  foe: StageFoe;
  beats: TimedBeat[];
  pace: number;
  isGroup: boolean;
  /** Stands at the right edge of the stage. */
  isLast: boolean;
  isTarget: boolean;
  onSetTarget?: (foeId: string | null) => void;
  className: string;
  figureClassName: string;
}

function StageOpponent({
  foe, beats, pace, isGroup, isLast, isTarget, onSetTarget, className, figureClassName,
}: StageOpponentProps) {
  const hp = useDelayedValue(foe.hp, (damageLandsAt(beats.at(-1), foe.id) ?? 0) * pace);
  const isFallen = hp <= 0;
  return (
    <div
      className={cn(
        'relative flex flex-col items-center justify-between rounded',
        className,
        isTarget && 'border-[var(--rpg-gold)] bg-[var(--rpg-gold)]/15',
      )}
    >
      <div className={cn('relative z-[16] w-full', isFallen && 'opacity-50')}>
        <StagePlate fighter={{ ...foe, hp }} role={foe.role} />
      </div>
      <StageFigure
        id={foe.id}
        imageSrc={foe.imageSrc}
        gear={foe.gear}
        beats={beats}
        pace={pace}
        reach={isGroup ? '-20px 16px' : '-28px 6px'}
        effects={foe.effects}
        isFallen={isFallen}
        warning={foe.warning}
        isLast={isLast}
        className={figureClassName}
      />
      {onSetTarget && foe.hp > 0 && (
        <button
          type="button"
          aria-label={`Target ${foe.name}`}
          aria-pressed={isTarget}
          onClick={() => onSetTarget(isTarget ? null : foe.id)}
          className="absolute inset-0 z-20 rounded"
        />
      )}
    </div>
  );
}

/**
 * The scene of a fight: the hero on one side, one opponent or up to five on the other,
 * in front of the place where they meet. On a phone a group stands behind the hero's
 * line, on a wide screen everybody stands side by side.
 */
export function FightStage({
  backgroundSrc,
  hero,
  foes,
  prize,
  beats,
  pace = 1,
  header,
  caption,
  targetId = null,
  onSetTarget,
}: FightStageProps) {
  const heroGear = useHeroGear();
  const isGroup = foes.length > 1;
  const isCrowd = foes.length > 2;
  // Two to a row, or three when there are three or five.
  const perRow = isCrowd && foes.length !== 4 ? 3 : isGroup ? 2 : 1;
  // On most phones two rows would otherwise push the hero behind the controls.
  const isTight = foes.length > perRow;

  const lookOfMove = (move: StageMove) => {
    if (move.by === STAGE_HERO) {
      const look = lookOf(move, { name: hero.name, gear: heroGear });
      return isGroup ? afterRun(look) : look;
    }
    const foe = foes.find(({ id }) => id === move.by);
    // Only another player has no picture.
    return lookOf(move, { name: foe?.name ?? '', gear: foe?.imageSrc ? undefined : foe?.gear ?? {} });
  };
  const timedBeats = beats.map((beat) => timeBeat(beat, lookOfMove));
  const beat = timedBeats.at(-1);
  const heroHp = useDelayedValue(hero.hp, (damageLandsAt(beat, STAGE_HERO) ?? 0) * pace);

  const sceneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const quake = beat?.moves.find(({ look, targets }) => look.isQuake && targets.some(({ outcome }) => outcome === 'hit'));
    if (!quake || pace < MIN_FLASH_PACE) return;
    play(
      sceneRef.current,
      [{ translate: '0' }, { translate: '0 4px' }, { translate: '0 -3px' }, { translate: '0 2px' }, { translate: '0' }],
      { duration: 260 * pace, delay: quake.landsAt * pace },
    );
    // A beat plays once, when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat?.key]);

  return (
    <section
      aria-label="Fight"
      className="fight-stage @container relative isolate overflow-hidden rounded-lg border border-[var(--rpg-border)] bg-[var(--rpg-background)]"
    >
      {header && (
        <div className="border-b border-black/60 bg-[var(--rpg-surface)]/90 px-3 py-2">{header}</div>
      )}

      <div ref={sceneRef} className="relative">
        {backgroundSrc && (
          <div
            className="absolute inset-0 -z-10 bg-cover bg-[center_85%]"
            style={{ backgroundImage: `linear-gradient(#0009, #0000 40%, #0000 75%, #0009), url(${backgroundSrc})` }}
          />
        )}

        <div
          className={cn(
            'grid grid-cols-2 gap-x-2 p-3',
            isGroup
              ? 'gap-y-2 @2xl:min-h-88 @2xl:grid-cols-[15rem_minmax(0,1fr)]'
              : 'min-h-88 grid-rows-[auto_1fr]',
          )}
        >
          <div
            className={cn(
              // In front of the hero, whose weapon would cover the numbers.
              'relative z-20',
              isGroup ? 'order-3 self-center @2xl:order-1 @2xl:self-start' : 'col-start-1 row-start-1',
            )}
          >
            <StagePlate fighter={{ ...hero, hp: heroHp }} />
          </div>

          <div
            className={cn('flex items-end self-end', isGroup ? 'order-2' : 'col-start-1 row-start-2 justify-center')}
          >
            <StageFigure
              id={STAGE_HERO}
              gear={heroGear}
              beats={timedBeats}
              pace={pace}
              reach={isGroup ? undefined : '28px -6px'}
              effects={hero.effects}
              isFallen={heroHp <= 0}
              className={cn(
                isGroup ? 'size-32 @2xl:size-48' : DUEL_SIZE,
                isTight && 'max-sm:[@media(max-height:800px)]:size-24',
              )}
            />
          </div>

          <div
            className={cn(
              'flex flex-wrap justify-around gap-x-1 gap-y-2',
              isGroup
                ? 'order-1 col-span-2 @2xl:order-none @2xl:col-span-1 @2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1'
                : 'col-start-2 row-span-2 row-start-1',
            )}
          >
            {foes.map((foe, index) => (
              <StageOpponent
                key={foe.id}
                foe={foe}
                beats={timedBeats}
                pace={pace}
                isGroup={isGroup}
                isLast={index % perRow === perRow - 1 || index === foes.length - 1}
                isTarget={foe.hp > 0 && foe.id === targetId}
                onSetTarget={onSetTarget}
                className={isGroup ? cn('border border-transparent p-1', perRow === 3 ? 'w-[31%]' : 'w-[47%]') : 'w-full'}
                figureClassName={cn(
                  isCrowd ? 'size-24 @2xl:size-32' : isGroup ? 'size-32 @2xl:size-48' : DUEL_SIZE,
                  isTight && 'max-sm:[@media(max-height:800px)]:size-16',
                )}
              />
            ))}
            {prize}
          </div>
        </div>

        <StageEffects beat={beat} pace={pace} isDuel={!isGroup} />
      </div>

      {caption && (
        <div
          aria-live="polite"
          className="flex min-h-14 items-center justify-center gap-2 border-t border-black/60 bg-[var(--rpg-surface)]/90 px-3 py-1 text-center text-sm"
        >
          {caption}
        </div>
      )}
    </section>
  );
}
