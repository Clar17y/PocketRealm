'use client';

import type { ReactNode } from 'react';
import type { GameNumberKey } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';

interface GameRuleProps {
  name: GameNumberKey;
  /** The value of the number at which the rule doesn't apply. */
  off?: number;
  otherwise?: ReactNode;
  children: ReactNode;
}

/** A rule that a number switches on without a deploy, shown only while it applies. */
export function GameRule({ name, off = 0, otherwise = null, children }: GameRuleProps) {
  return useGameNumbers()[name] === off ? otherwise : children;
}
