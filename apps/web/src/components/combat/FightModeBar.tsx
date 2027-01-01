'use client';

import { PixelButton } from '@/components/PixelButton';
import { DockedActionBar } from '@/components/common/DockedActionBar';
import { TEMPLATE_BONUS } from './templateBonus.constants';

interface FightModeBarProps {
  disabled: boolean;
  onStartFight: () => void;
  onAutoResolve: () => void;
}

/** Before a fight: shall the player go through the rounds, or the template fight alone? */
export function FightModeBar({ disabled, onStartFight, onAutoResolve }: FightModeBarProps) {
  return (
    <DockedActionBar className="flex gap-2">
      <PixelButton variant="secondary" className="flex-1 leading-tight" onClick={onStartFight} disabled={disabled}>
        Round by Round
        <span className="block text-xs font-normal">You can step in</span>
      </PixelButton>
      <PixelButton className="flex-1 leading-tight" onClick={onAutoResolve} disabled={disabled}>
        Auto-Resolve
        <span className="block text-xs font-normal">{TEMPLATE_BONUS}</span>
      </PixelButton>
    </DockedActionBar>
  );
}
