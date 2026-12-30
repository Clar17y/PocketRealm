'use client';

import type { GameNumberKey } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import { formatNumber, formatPercent } from '@/lib/format';

interface GameNumberProps {
  name: GameNumberKey;
  percent?: boolean;
}

/** A number that can change without a deploy, as the server uses it now. */
export function GameNumber({ name, percent = false }: GameNumberProps) {
  const value = useGameNumbers()[name];
  return percent ? formatPercent(value) : formatNumber(value);
}
