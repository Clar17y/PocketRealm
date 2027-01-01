'use client';

import { useMemo } from 'react';
import { canAfford, canUsePotion, isRooted } from '@pocketrealm/game-engine';
import { BASE_ACTION_DEFINITIONS } from '@pocketrealm/shared/constants/combatActionDefinitions';
import type { ActionDefinition, BossActiveEffect, CombatPotion, NextTemplateAction } from '@pocketrealm/shared';
import { PixelButton } from '@/components/PixelButton';
import { getTemplatePickerSections } from '@/components/screens/templatePickerActions';
import { cn } from '@/lib/utils';

export interface MoveGridProps {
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
  disabled?: boolean;
  /** Plays a round. Without a move of the player's own the template plays. */
  onPlay: (actionId?: string) => void;
}

/** A round is usually back before the buttons fade, so they don't flicker. */
const CALM = 'disabled:delay-300';

function moveName(actionId: string): string {
  return (BASE_ACTION_DEFINITIONS[actionId]?.name ?? actionId).replace(/^Use /, '');
}

function formatCost({ cost: { stamina, mana } }: ActionDefinition): string {
  return [stamina > 0 && `${stamina} STA`, mana > 0 && `${mana} MP`].filter(Boolean).join(' ') || 'Free';
}

/** The next round of a fight: the template's move, or another one in its place. */
export function MoveGrid({
  unlockedActions, next, stamina, mana, activeEffects, potions, disabled, onPlay,
}: MoveGridProps) {
  const moves = useMemo(() => {
    const all = getTemplatePickerSections(unlockedActions).flatMap(({ actions }) => actions);
    return [...all.filter(({ potionType }) => !potionType), ...all.filter(({ potionType }) => potionType)];
  }, [unlockedActions]);

  const isHeld = isRooted({ activeEffects });
  const isPossible = (move: ActionDefinition) => !isHeld
    && canAfford(move, stamina, mana)
    && (!move.potionType || canUsePotion(move.potionType, activeEffects));

  return (
    <div className="space-y-2">
      <PixelButton className={cn('w-full', CALM)} disabled={disabled} onClick={() => onPlay()}>
        Next Round: {moveName(next.actionId)}
      </PixelButton>
      {next.intendedActionId !== next.actionId && (
        <p className="text-center text-xs text-[var(--rpg-text-secondary)]">
          {isHeld
            ? 'You can\'t move, so you can only defend.'
            : `You are too tired for your template's ${moveName(next.intendedActionId)}.`}
        </p>
      )}

      <div role="group" aria-label="Your own move" className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
        {moves.map((move) => {
          const potionsLeft = move.potionType && (potions[move.potionType] ?? 0);
          if (potionsLeft === 0) return null;
          const isNext = move.id === next.actionId;
          return (
            <button
              key={move.id}
              type="button"
              title={move.description}
              disabled={disabled || !isPossible(move)}
              onClick={() => onPlay(isNext ? undefined : move.id)}
              className={cn(
                'flex min-h-12 flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center leading-tight',
                'transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-40',
                CALM,
                isNext
                  ? 'border-[var(--rpg-gold)] bg-[var(--rpg-gold)]/15'
                  : 'border-[var(--rpg-border)] bg-[var(--rpg-surface)] hover:border-[var(--rpg-text-secondary)]',
              )}
            >
              <span className="text-sm font-semibold text-[var(--rpg-text-primary)]">
                {moveName(move.id)}{potionsLeft && ` ×${potionsLeft}`}
              </span>
              <span className="text-xs text-[var(--rpg-text-secondary)]">{formatCost(move)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
