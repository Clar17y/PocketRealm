'use client';

import type { GameNumberKey } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import { formatNumber, formatPercent } from '@/lib/format';

interface GameNumberProps {
  name: GameNumberKey;
  times?: number;
  percent?: boolean;
}

/** A number that can change without a deploy, as the server uses it now. */
export function GameNumber({ name, times = 1, percent = false }: GameNumberProps) {
  const value = useGameNumbers()[name] * times;
  return percent ? formatPercent(value) : formatNumber(value);
}
