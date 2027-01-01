'use client';

import { useMemo, useState } from 'react';
import { FastForward, X } from 'lucide-react';
import { canAfford, canUsePotion, isRooted } from '@pocketrealm/game-engine';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type {
  ActionDefinition, BossActiveEffect, CombatPotion, MobTelegraphEntry, NextTemplateAction,
} from '@pocketrealm/shared';
import { PixelButton } from '@/components/PixelButton';
import { ModalOverlay } from '@/components/common/ModalOverlay';
import { getTemplatePickerSections } from '@/components/screens/templatePickerActions';
import { useRecentMoves } from '@/hooks/useRecentMoves';
import { moveImageSrc, uiIconSrc } from '@/lib/assets';
import { SMALL_MOVE_IMAGES } from '@/lib/moveImages.constants';
import { cn } from '@/lib/utils';

export interface MoveBarProps {
  /** Moves from the skill tree, besides those that everybody knows */
  unlockedActions: string[];
  /** What the template does next */
  next: NextTemplateAction;
  stamina: number;
  mana: number;
  /** What works on the player after the last round */
  activeEffects: BossActiveEffect[];
  /** Those in the backpack, by kind */
  potions: Partial<Record<CombatPotion['potionType'], number>>;
  /** The attacks announced for this round. Servers that don't know them leave them out. */
  telegraphs?: MobTelegraphEntry[];
  disabled?: boolean;
  /** Plays a round. Without a move of the player's own the template plays. */
  onPlay: (actionId?: string) => void;
  /** Leaves the rest of the fight to the template. */
  onAutoResolve: () => void;
}

/** A round is usually back before the buttons fade, so they don't flicker. */
const CALM = 'disabled:delay-300';
/** All tiles look alike: the picture in the middle, a number in some of its corners, and below it room for two lines. */
const TILE = 'relative flex h-[4.25rem] flex-col items-center rounded-lg border py-1 text-center text-[11px] font-semibold leading-none text-[var(--rpg-text-primary)]';
const TILE_PICTURE = 'size-9 shrink-0 object-contain image-rendering-pixelated';
const TILE_NAME = 'flex h-5.5 items-center';
const CORNER = 'absolute font-pixel text-[10px] font-normal [text-shadow:0_1px_0_#000,0_0_3px_#000,0_0_3px_#000]';
/** Needs narrower letters to fit into a tile */
const LONG_WORD = /\w{10}/;
const STAMINA = 'text-[var(--color-teal-400)]';
const MANA = 'text-[var(--rpg-blue-light)]';

const GROUPS = [
  { title: 'Attacks', has: ({ category }: ActionDefinition) => category === 'offensive' },
  { title: 'Defence and Support', has: ({ category, potionType }: ActionDefinition) => category !== 'offensive' && !potionType },
  { title: 'Potions', has: ({ potionType }: ActionDefinition) => potionType !== undefined },
];

function moveName(actionId: string): string {
  return (BASE_ACTION_DEFINITIONS[actionId]?.name ?? actionId).replace(/^Use /, '');
}

function MoveImage({ actionId }: { actionId: string }) {
  return <img src={moveImageSrc(actionId)} alt="" className={cn(TILE_PICTURE, SMALL_MOVE_IMAGES.has(actionId) && 'scale-180')} />;
}

/** Needed in a hurry, so these moves always stand at the front. */
function isForEmergencies({ avoidsPhysical, resistsMagic, potionType }: ActionDefinition): boolean {
  return Boolean(avoidsPhysical || resistsMagic || potionType === 'hp');
}

/** After the moves for emergencies come those that the player last picked. */
function inBarOrder(moves: ActionDefinition[], recent: string[]): ActionDefinition[] {
  const placeOf = (move: ActionDefinition) => {
    if (isForEmergencies(move)) return move.potionType ? -1 : -2;
    return recent.includes(move.id) ? recent.indexOf(move.id) : recent.length;
  };
  return [...moves].sort((a, b) => placeOf(a) - placeOf(b));
}

/**
 * The next round of a fight: the template's move, or another one in its place.
 * However many moves the player has learned, it stays two rows high. A panel shows all of them.
 */
export function MoveBar({
  unlockedActions, next, stamina, mana, activeEffects, potions, telegraphs = [], disabled, onPlay, onAutoResolve,
}: MoveBarProps) {
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [recent, remember] = useRecentMoves();
  const known = useMemo(
    () => getTemplatePickerSections(unlockedActions).flatMap(({ actions }) => actions),
    [unlockedActions],
  );
  const moves = known.filter(({ potionType }) => !potionType || potions[potionType]);

  const isHeld = isRooted({ activeEffects });
  const isPossible = (move: ActionDefinition) => !isHeld
    && canAfford(move, stamina, mana)
    && (!move.potionType || canUsePotion(move.potionType, activeEffects));
  const isAnnounced = (damageType: string) => telegraphs.some((attack) => attack.damageType === damageType);

  const pick = (move: ActionDefinition) => {
    setIsPanelOpen(false);
    if (!isForEmergencies(move)) remember(move.id);
    onPlay(move.id === next.actionId ? undefined : move.id);
  };

  const toTile = (move: ActionDefinition, className: string) => {
    const isNext = move.id === next.actionId;
    const stopsAttack = (move.avoidsPhysical && isAnnounced('physical')) || (move.resistsMagic && isAnnounced('magic'));
    return (
      <button
        key={move.id}
        type="button"
        title={move.description}
        aria-label={[
          moveName(move.id),
          move.potionType && `${potions[move.potionType]} left`,
          move.cost.stamina > 0 && `${move.cost.stamina} stamina`,
          move.cost.mana > 0 && `${move.cost.mana} mana`,
          stopsAttack && 'stops the announced attack',
        ].filter(Boolean).join(', ')}
        disabled={disabled || !isPossible(move)}
        onClick={() => pick(move)}
        className={cn(
          TILE,
          'transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-40',
          CALM,
          stopsAttack ? 'border-[var(--rpg-red-light)] bg-[#4a1414]' : 'border-[var(--rpg-border)] bg-[var(--rpg-surface-light)]',
          isNext && 'border-[var(--rpg-gold)]',
          LONG_WORD.test(move.name) && 'tracking-tighter',
          className,
        )}
      >
        <MoveImage actionId={move.id} />
        {move.cost.stamina > 0 && <span className={cn(CORNER, STAMINA, 'left-1 top-1')}>{move.cost.stamina}</span>}
        {move.cost.mana > 0 && <span className={cn(CORNER, MANA, 'left-1 top-7')}>{move.cost.mana}</span>}
        {move.potionType && <span className={cn(CORNER, 'right-1 top-1')}>{potions[move.potionType]}</span>}
        <span className={TILE_NAME}>{moveName(move.id)}</span>
      </button>
    );
  };

  return (
    <div
      className="space-y-2 lg:flex lg:gap-2 lg:space-y-0"
      onKeyDown={({ key }) => { if (key === 'Escape') setIsPanelOpen(false); }}
    >
      <div className="flex gap-2 lg:w-96 lg:shrink-0">
        <PixelButton
          className={cn('flex min-w-0 flex-1 items-center justify-center gap-2 py-1', CALM)}
          disabled={disabled}
          onClick={() => onPlay()}
        >
          <MoveImage actionId={next.actionId} />
          <span className="min-w-0 leading-tight">
            Next Round: {moveName(next.actionId)}
            {next.intendedActionId !== next.actionId && (
              <span className="block text-xs font-normal">
                {isHeld ? 'You can\'t move' : `Too tired for ${moveName(next.intendedActionId)}`}
              </span>
            )}
          </span>
        </PixelButton>
        <PixelButton
          variant="secondary"
          className={cn('flex w-14 flex-col items-center justify-center px-0 py-0 text-xs leading-none', CALM)}
          title="Your template fights the rest"
          aria-label="Auto-Resolve the Rest"
          disabled={disabled}
          onClick={onAutoResolve}
        >
          <FastForward size={20} aria-hidden />
          Auto
        </PixelButton>
      </div>

      <div className="flex min-w-0 flex-1 gap-1">
        <div role="group" aria-label="Your own move" className="scrollbar-hide flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {inBarOrder(moves, recent).map((move) => toTile(move, 'w-14 shrink-0'))}
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setIsPanelOpen(true)}
          className={cn(TILE, 'w-14 shrink-0 border-[var(--rpg-border)]')}
        >
          <img src={uiIconSrc('scroll')} alt="" className={cn(TILE_PICTURE, 'scale-150')} />
          <span className={TILE_NAME}>All {moves.length} Moves</span>
        </button>
      </div>

      {isPanelOpen && (
        <ModalOverlay placement="bottom" opacity={40} onClose={() => setIsPanelOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="All Moves"
            className="max-h-[75dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-xl border border-b-0 border-[var(--rpg-border)] bg-[var(--rpg-surface)] px-4 pb-[calc(env(safe-area-inset-bottom)_+_1rem)] lg:max-w-3xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between bg-[var(--rpg-surface)] pt-2">
              <p className="text-sm text-[var(--rpg-text-secondary)]">
                Tap a move to play it. Its cost: <span className={STAMINA}>stamina</span>, <span className={MANA}>mana</span>
              </p>
              <button
                type="button"
                autoFocus
                aria-label="Close"
                onClick={() => setIsPanelOpen(false)}
                className="-mr-2 flex size-10 shrink-0 items-center justify-center text-[var(--rpg-text-secondary)]"
              >
                <X size={20} aria-hidden />
              </button>
            </div>
            {GROUPS.map(({ title, has }) => moves.some(has) && (
              <section key={title} className="space-y-1">
                <h3 className="text-sm font-semibold text-[var(--rpg-gold)]">{title}</h3>
                <div className="grid grid-cols-5 gap-1 lg:grid-cols-10">{moves.filter(has).map((move) => toTile(move, 'px-1'))}</div>
              </section>
            ))}
          </div>
        </ModalOverlay>
      )}
    </div>
  );
}
