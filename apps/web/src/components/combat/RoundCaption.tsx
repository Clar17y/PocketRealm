import type { ReactNode } from 'react';
import type { ExpeditionRoundLog, MobTelegraphEntry } from '@pocketrealm/shared';
import { beatOfRound, isPlayerMove, STAGE_HERO } from './fightStageUtils';
import { MoveImage } from './MoveImage';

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
  const move = log && beatOfRound(log).moves.find(({ by, actionId }) => by === STAGE_HERO && actionId);
  const isExhausted = log?.phases.playerAttacks.some(({ entryType }) => entryType === 'exhausted');
  return (
    <>
      {move?.actionId && isPlayerMove(move.actionId) && <MoveImage actionId={move.actionId} className="size-8" />}
      <div>
        {log ? (
          <span className="font-pixel text-[8px] text-[var(--rpg-text-secondary)]">
            Round {log.round}{totalRounds && ` / ${totalRounds}`}
          </span>
        ) : hint}
        {move && (
          <span className="ml-2 text-[var(--rpg-text-primary)]">{isExhausted ? 'Exhausted' : move.label}</span>
        )}
        <AnnouncedAttacks telegraphs={telegraphs} />
      </div>
    </>
  );
}

export function AnnouncedAttacks({ telegraphs }: Pick<RoundCaptionProps, 'telegraphs'>) {
  if (telegraphs.length === 0) return null;
  return (
    <div className="font-bold text-[var(--rpg-red-light)]">
      {telegraphs.length === 1
        ? telegraphs[0].warningText
        : `${telegraphs.length} monsters are preparing strong attacks!`}
    </div>
  );
}
