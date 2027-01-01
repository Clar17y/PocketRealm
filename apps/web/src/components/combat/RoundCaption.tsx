import type { ReactNode } from 'react';
import type { ExpeditionRoundLog, MobTelegraphEntry } from '@pocketrealm/shared';

interface RoundCaptionProps {
  /** The round on the stage. Missing before the first one. */
  log?: ExpeditionRoundLog;
  /** Known when a whole fight is played back. */
  totalRounds?: number;
  /** What to say before the first round */
  hint?: ReactNode;
  /** The attacks that the monsters have announced for the next round */
  telegraphs: readonly MobTelegraphEntry[];
}

/** The round, the player's move in it, and who has announced an attack for the next one. */
export function RoundCaption({ log, totalRounds, hint, telegraphs }: RoundCaptionProps) {
  const [move] = log ? [...log.phases.defences, ...log.phases.playerAttacks] : [];
  return (
    <div>
      {log ? (
        <span className="font-pixel text-[8px] text-[var(--rpg-text-secondary)]">
          Round {log.round}{totalRounds && ` / ${totalRounds}`}
        </span>
      ) : hint}
      {move && (
        <span className="ml-2 text-[var(--rpg-text-primary)]">
          {move.entryType === 'exhausted' ? 'Exhausted' : move.actionLabel}
        </span>
      )}
      {telegraphs.length > 0 && (
        <div className="font-bold text-[var(--rpg-red-light)]">
          {telegraphs.length === 1
            ? telegraphs[0].warningText
            : `${telegraphs.length} monsters are preparing strong attacks!`}
        </div>
      )}
    </div>
  );
}
