'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Sparkles, Swords } from 'lucide-react';
import type { BossActiveEffect, EncounterMobRole, WornGear } from '@pocketrealm/shared';
import { EffectPill, HpBar, MobRolePill } from '@/components/common/combat';
import { cn } from '@/lib/utils';
import { STAGE_HERO } from './fightStageUtils';
import type { StageBeat, StagePop, StageWarning } from './fightStageUtils';
import { HeroFigure, useHeroGear } from './HeroFigure';
import { measureGround } from './spriteGround';
import type { SpriteGround } from './spriteGround';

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

const POP_TONE: Record<StagePop['tone'], string> = {
  damage: 'text-2xl text-white',
  critical: 'text-2xl text-[#ffd76a]',
  heal: 'text-2xl text-[#8fe07a]',
  // Small, so it needs a dark ground in front of light clothes. A long name takes a second line.
  note: 'w-max max-w-full whitespace-normal rounded bg-black/70 px-1 py-0.5 text-center text-sm leading-none text-[#8fd3e8]',
};

/** Where numbers that rise at the same time start, right and down from the middle of the figure. */
const NUMBER_PLACES_PX = [[0, 0], [-46, 8], [46, 8], [-24, 32], [24, 32]];
const NUMBERS_PER_ROW = 3;
const ROW_PX = 32;

/** Each of two opponents may fill its half of the stage up to the edge, so that nothing of a wide monster is cut off. */
const DUEL_SIZE = 'aspect-square w-48 max-w-[calc(100%_+_1.5rem)]';

/** A faster playback would flash more than three times a second, which can trigger seizures. */
const MIN_FLASH_PACE = 0.42;

/** Where the shadow of a dressed figure lies. That of a monster follows from its picture. */
const HERO_GROUND: SpriteGround = { left: 0.14, right: 0.14, bottom: 0.06 };

function percent(share: number): string {
  return `${share * 100}%`;
}

function isDamage({ tone }: StagePop): boolean {
  return tone === 'damage' || tone === 'critical';
}

/** Words are too wide to stand side by side. Each has a row of its own, below the numbers. */
function placeOf(pop: StagePop, pops: StagePop[]): number[] {
  const numbers = pops.filter(({ tone }) => tone !== 'note');
  if (pop.tone !== 'note') return NUMBER_PLACES_PX[numbers.indexOf(pop) % NUMBER_PLACES_PX.length];
  const words = pops.filter(({ tone }) => tone === 'note');
  return [0, ROW_PX * (Math.ceil(numbers.length / NUMBERS_PER_ROW) + words.indexOf(pop))];
}

function play(element: Element | null, keyframes: Keyframe[], timing: KeyframeAnimationOptions): void {
  // jsdom has no animations.
  if (!element?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  element.animate(keyframes, timing);
}

/** Keeps the old value for a moment. What the monsters' answer changes must not change when the round begins. */
function useDelayedValue<T>(value: T, delayMs: number): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setShown(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return delayMs === 0 ? value : shown;
}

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

/** The attack that is coming, above the head of the monster that makes it. */
function WarningSign({ warning: { actionLabel, damageType, expectedDamage } }: { warning: StageWarning }) {
  const Icon = damageType === 'magic' ? Sparkles : Swords;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center">
      <div className="rounded border border-[var(--rpg-red-light)] bg-[#4a1414] px-1.5 py-0.5 text-center text-xs font-semibold leading-tight text-white">
        {actionLabel}
        {expectedDamage !== undefined && (
          <div className="flex items-center justify-center gap-1 font-pixel text-[10px]">
            <Icon size={12} aria-label={damageType} />{expectedDamage}
          </div>
        )}
      </div>
    </div>
  );
}

interface StageFigureProps {
  id: string;
  imageSrc?: string;
  gear?: WornGear;
  beats: StageBeat[];
  pace: number;
  /** Where an attack goes, as x and y. */
  reach: string;
  effects?: BossActiveEffect[];
  isFallen: boolean;
  warning?: StageWarning;
  /** Stands at the right edge of the stage. */
  isLast?: boolean;
  className: string;
}

function StageFigure({
  id, imageSrc, gear = {}, beats, pace, reach, effects = [], isFallen, warning, isLast, className,
}: StageFigureProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLDivElement>(null);
  const restRef = useRef<HTMLDivElement>(null);
  const strikeRef = useRef<HTMLDivElement>(null);
  const [ground, setGround] = useState(HERO_GROUND);
  const beat = beats.at(-1);
  const answers = beat?.strikes.filter(({ by }) => by !== STAGE_HERO) ?? [];
  const shownWarning = useDelayedValue(warning, Math.max(0, ...answers.map(({ delayMs }) => delayMs)) * pace);
  const currentWarning = isFallen ? undefined : shownWarning;

  useEffect(() => {
    if (!beat) return;
    for (const { by, delayMs } of beat.strikes) {
      if (by !== id) continue;
      const timing = { duration: 340 * pace, delay: delayMs * pace };
      play(bodyRef.current, [{ translate: '0' }, { translate: reach, offset: 0.35 }, { translate: '0' }], timing);
      play(restRef.current, [{ opacity: 0 }, { opacity: 0 }], timing);
      play(strikeRef.current, [{ opacity: 1 }, { opacity: 1 }], timing);
    }
    const hit = beat.pops.find((pop) => pop.target === id && isDamage(pop));
    if (hit && pace >= MIN_FLASH_PACE) {
      play(
        figureRef.current,
        [{ filter: 'brightness(0) invert(1)' }, { filter: 'brightness(0) invert(1)' }],
        { duration: 110 * pace, delay: hit.delayMs * pace },
      );
    }
    // A beat plays once, when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat?.key]);

  return (
    <div className={cn('relative shrink-0', className)}>
      <div
        ref={bodyRef}
        className={cn('absolute inset-0 transition-opacity duration-500', isFallen && 'opacity-0 delay-200')}
      >
        <div
          className="absolute h-[8%] rounded-[50%] bg-black/60"
          style={{ left: percent(ground.left), right: percent(ground.right), bottom: percent(ground.bottom - 0.03) }}
        />
        <div ref={figureRef} className={cn('stage-idle absolute inset-0', currentWarning && 'stage-preparing')}>
          {imageSrc ? (
            <img
              src={imageSrc}
              alt=""
              onLoad={({ currentTarget }) => setGround(measureGround(currentTarget) ?? HERO_GROUND)}
              className="absolute inset-0 size-full image-rendering-pixelated"
            />
          ) : (
            <div className={cn('absolute inset-0', id !== STAGE_HERO && '-scale-x-100')}>
              <HeroFigure ref={restRef} gear={gear} pose={id === STAGE_HERO && beat?.isHeroGuarding ? 'guard' : 'stand'} />
              <HeroFigure ref={strikeRef} gear={gear} pose="strike" className="opacity-0" />
            </div>
          )}
        </div>
      </div>

      {currentWarning && <WarningSign warning={currentWarning} />}

      {/* On top of the feet, so that the stage keeps still when an effect begins or ends. */}
      {effects.length > 0 && !isFallen && (
        <div className="absolute inset-x-0 bottom-0 z-30 flex flex-wrap-reverse justify-center gap-1 *:flex *:rounded *:bg-black/70">
          {effects.map((effect, index) => (
            <EffectPill
              key={index}
              effect={effect}
              isDebuff={id !== STAGE_HERO || undefined}
              align={isLast ? 'right' : 'left'}
            />
          ))}
        </div>
      )}

      {beats.flatMap(({ key, pops }) => pops
        .filter(({ target }) => target === id)
        .map((pop, index, ownPops) => {
          const { text, tone, delayMs } = pop;
          const [right, down] = placeOf(pop, ownPops);
          return (
            <span
              key={`${key}-${index}`}
              aria-hidden
              className={cn(
                'stage-pop pointer-events-none absolute z-10 whitespace-nowrap font-pixel leading-none',
                POP_TONE[tone],
                key !== beat?.key && 'stage-pop-past',
              )}
              style={{
                left: `calc(50% + ${right}px)`,
                top: `calc(25% + ${down}px)`,
                animationDelay: `${delayMs * pace}ms`,
              }}
            >
              {text}
            </span>
          );
        }))}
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
  const landsAt = beats.at(-1)?.pops.find((pop) => pop.target === STAGE_HERO && isDamage(pop))?.delayMs ?? 0;
  const heroHp = useDelayedValue(hero.hp, landsAt * pace);

  return (
    <section
      aria-label="Fight"
      className="fight-stage @container relative isolate overflow-hidden rounded-lg border border-[var(--rpg-border)] bg-[var(--rpg-background)]"
    >
      {header && (
        <div className="border-b border-black/60 bg-[var(--rpg-surface)]/90 px-3 py-2">{header}</div>
      )}

      <div className="relative">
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
            className={cn(
              // In front of the monsters, so that a weapon reaches them.
              'relative z-10 flex items-end self-end',
              isGroup ? 'order-2' : 'col-start-1 row-start-2 justify-center',
            )}
          >
            <StageFigure
              id={STAGE_HERO}
              gear={heroGear}
              beats={beats}
              pace={pace}
              reach={isGroup ? '26px -16px' : '28px -6px'}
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
            {foes.map((foe, index) => {
              const isFallen = foe.hp <= 0;
              const isTarget = !isFallen && foe.id === targetId;
              return (
                <div
                  key={foe.id}
                  className={cn(
                    'relative flex flex-col items-center justify-between rounded',
                    isGroup ? cn('border border-transparent p-1', perRow === 3 ? 'w-[31%]' : 'w-[47%]') : 'w-full',
                    isTarget && 'border-[var(--rpg-gold)] bg-[var(--rpg-gold)]/15',
                    isFallen && 'opacity-50',
                  )}
                >
                  <StagePlate fighter={foe} role={foe.role} />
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
                    isLast={index % perRow === perRow - 1 || index === foes.length - 1}
                    className={cn(
                      isCrowd ? 'size-24 @2xl:size-32' : isGroup ? 'size-32 @2xl:size-48' : DUEL_SIZE,
                      isTight && 'max-sm:[@media(max-height:800px)]:size-16',
                    )}
                  />
                  {onSetTarget && !isFallen && (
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
            })}
            {prize}
          </div>
        </div>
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
