'use client';

import { useEffect, useRef, useState } from 'react';
import { Sparkles, Swords } from 'lucide-react';
import type { BossActiveEffect, WornGear } from '@pocketrealm/shared';
import { EffectPill } from '@/components/common/combat';
import { useDelayedValue } from '@/hooks/useDelayedValue';
import { cn } from '@/lib/utils';
import { effectsLandAt, flashesAt } from './beatTiming';
import type { TimedBeat } from './beatTiming';
import { act, canAnimate, cutShort, MIN_FLASH_PACE, play, react } from './figureMotion';
import { isHeroSide, isPlayerMove } from './fightStageUtils';
import type { StagePop, StageWarning } from './fightStageUtils';
import { HeroFigure } from './HeroFigure';
import { MoveImage } from './MoveImage';
import { measureGround } from './spriteGround';
import type { SpriteGround } from './spriteGround';

const POP_TONE: Record<StagePop['tone'], string> = {
  damage: 'text-white',
  critical: 'text-[#ffd76a]',
  heal: 'text-[#8fe07a]',
  // Small, so it needs a dark ground in front of light clothes. A long name takes a second line.
  note: 'w-max max-w-full whitespace-normal rounded bg-black/70 px-1 py-0.5 text-center text-sm leading-none text-[#8fd3e8]',
};

/** Numbers are large, but not where ten figures share a stage. The pixel font is sharp at multiples of 8. */
const NUMBER_PX = 24;
const SMALL_NUMBER_PX = 16;
/** Where numbers that rise at the same time start, right and down from the middle of the figure, for large ones. */
const NUMBER_PLACES_PX = [[0, 0], [-46, 8], [46, 8], [-24, 32], [24, 32]];
/** The same for a figure at the left edge of the stage. At the right edge they are the other way round. */
const EDGE_PLACES_PX = [[0, 0], [0, 32], [46, 8], [46, 40]];
const ROW_PX = 32;

/** So long the picture of a move is seen. In a single fight the next one comes after 800 ms. */
const SIGN_MS = 780;

/** Short, so that it doesn't hide what hits the figure. */
const FLASH_MS = 70;

/** Where the shadow of a dressed figure lies. That of a monster follows from its picture. */
const HERO_GROUND: SpriteGround = { left: 0.14, right: 0.14, bottom: 0.06 };

function percent(share: number): string {
  return `${share * 100}%`;
}

/** Words are too wide to stand side by side. Each has a row of its own, below the numbers. */
function placeOf(pop: StagePop, pops: StagePop[], edge?: 'left' | 'right'): number[] {
  const places = edge ? EDGE_PLACES_PX : NUMBER_PLACES_PX;
  const numbers = pops.filter(({ tone }) => tone !== 'note');
  if (pop.tone !== 'note') {
    const [right, down] = places[numbers.indexOf(pop) % places.length];
    return [edge === 'right' ? -right : right, down];
  }
  const words = pops.filter(({ tone }) => tone === 'note');
  const rows = places.slice(0, numbers.length).map(([, down]) => Math.floor(down / ROW_PX) + 1);
  return [0, ROW_PX * (Math.max(0, ...rows) + words.indexOf(pop))];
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
  beats: TimedBeat[];
  pace: number;
  isDuel: boolean;
  effects?: BossActiveEffect[];
  isFallen: boolean;
  warning?: StageWarning;
  /** Stands at the right edge of the stage. */
  isLast?: boolean;
  /** Stands so close to this edge that there is no room for numbers on that side. */
  edge?: 'left' | 'right';
  hasSmallNumbers?: boolean;
  className: string;
}

export function StageFigure({
  id, imageSrc, gear = {}, beats, pace, isDuel, effects, isFallen, warning, isLast, edge, hasSmallNumbers, className,
}: StageFigureProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLDivElement>(null);
  const poseRef = useRef<HTMLDivElement>(null);
  const [ground, setGround] = useState(HERO_GROUND);
  const isOurs = isHeroSide(id);
  const isLying = isOurs && isFallen;
  const beat = beats.at(-1);
  const answers = beat?.moves.filter(({ by, actionId, isAnswer }) => !isHeroSide(by) && (actionId || isAnswer)) ?? [];
  const shownWarning = useDelayedValue(warning, Math.max(0, ...answers.map(({ startsAt }) => startsAt)) * pace);
  const currentWarning = isFallen ? undefined : shownWarning;
  const shownEffects = useDelayedValue(effects, (effectsLandAt(beat, id, effects) ?? 0) * pace) ?? [];
  const ownMove = imageSrc ? undefined : beat?.moves.find(({ by, actionId }) => by === id && isPlayerMove(actionId));
  const numberPx = hasSmallNumbers ? SMALL_NUMBER_PX : NUMBER_PX;

  useEffect(() => {
    const root = rootRef.current;
    if (!beat || !canAnimate(root)) return;
    cutShort(root);
    const parts = { root, body: bodyRef.current, figure: figureRef.current, pose: poseRef.current };
    act(parts, beat.moves.filter(({ by }) => by === id), isDuel, pace);
    react(parts, id, beat.moves, pace);

    const flashAt = flashesAt(beat, id);
    if (flashAt !== undefined && pace >= MIN_FLASH_PACE) {
      play(
        figureRef.current,
        [{ filter: 'brightness(0) invert(1)' }, { filter: 'brightness(0) invert(1)' }],
        { duration: FLASH_MS * pace, delay: flashAt * pace },
      );
    }
    // A beat plays once, when it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat?.key]);

  return (
    <div ref={rootRef} data-figure={id} className={cn('relative shrink-0', className)}>
      <div
        ref={bodyRef}
        className={cn(
          'absolute inset-0 transition-opacity duration-500',
          // In front of the monsters, so that a weapon reaches them.
          isOurs ? 'z-10' : isFallen && 'opacity-0 delay-200',
        )}
      >
        <div
          className="absolute h-[8%] rounded-[50%] bg-black/60"
          style={{ left: percent(ground.left), right: percent(ground.right), bottom: percent(ground.bottom - 0.03) }}
        />
        <div
          ref={figureRef}
          className={cn(
            'absolute inset-0',
            isLying ? 'stage-lying' : 'stage-idle',
            currentWarning && 'stage-preparing',
          )}
        >
          {imageSrc ? (
            <img
              src={imageSrc}
              alt=""
              onLoad={({ currentTarget }) => setGround(measureGround(currentTarget) ?? HERO_GROUND)}
              className="absolute inset-0 size-full image-rendering-pixelated"
            />
          ) : (
            <div className={cn('absolute inset-0', !isOurs && '-scale-x-100')}>
              <HeroFigure ref={poseRef} gear={gear} pose={beat?.guarding.includes(id) ? 'guard' : 'stand'} />
            </div>
          )}
        </div>
      </div>

      {ownMove?.actionId && (
        <div
          key={`${beat?.key}-move`}
          className="stage-sign pointer-events-none absolute bottom-[98%] left-1/2 z-20 size-[21%] min-h-8 min-w-8 -translate-x-1/2 rounded border border-[var(--rpg-gold)] bg-[#1a1420]/90 p-0.5"
          style={{ animationDuration: `${SIGN_MS * pace}ms`, animationDelay: `${ownMove.startsAt * pace}ms` }}
        >
          <MoveImage actionId={ownMove.actionId} gear={gear} className="size-full" />
        </div>
      )}

      {currentWarning && <WarningSign warning={currentWarning} />}

      {/* On top of the feet, so that the stage keeps still when an effect begins or ends. */}
      {shownEffects.length > 0 && !isFallen && (
        <div className="absolute inset-x-0 bottom-0 z-30 flex flex-wrap-reverse justify-center gap-1 *:flex *:rounded *:bg-black/70">
          {shownEffects.map((effect, index) => (
            <EffectPill
              key={index}
              effect={effect}
              isDebuff={!isOurs || undefined}
              align={isLast ? 'right' : 'left'}
            />
          ))}
        </div>
      )}

      {beats.flatMap(({ key, moves }) => {
        const ownPops = moves.flatMap(({ pops, landsAt }) => (
          pops.filter(({ target }) => target === id).map((pop) => ({ ...pop, landsAt }))
        ));
        return ownPops.map((pop, index) => {
          const { text, tone, landsAt } = pop;
          const [right, down] = placeOf(pop, ownPops, edge).map((px) => px * (numberPx / NUMBER_PX));
          return (
            <span
              key={`${key}-${index}`}
              aria-hidden
              className={cn(
                'stage-pop pointer-events-none absolute z-20 whitespace-nowrap font-pixel leading-none',
                POP_TONE[tone],
                key !== beat?.key && 'stage-pop-past',
              )}
              style={{
                left: `calc(50% + ${right}px)`,
                top: `calc(25% + ${down}px)`,
                fontSize: tone === 'note' ? undefined : numberPx,
                animationDelay: `${landsAt * pace}ms`,
              }}
            >
              {text}
            </span>
          );
        });
      })}
    </div>
  );
}
