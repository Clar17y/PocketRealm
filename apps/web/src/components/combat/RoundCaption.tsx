import { splitEncounterMobDisplayName } from '@pocketrealm/shared';
import type { ExpeditionRoundLog } from '@pocketrealm/shared';

interface RoundCaptionProps {
  log: ExpeditionRoundLog;
  /** Known when a whole fight is played back. */
  totalRounds?: number;
}

/** The round, the player's move in it, and who has announced an attack for the next one. */
export function RoundCaption({ log, totalRounds }: RoundCaptionProps) {
  const [move] = [...log.phases.defences, ...log.phases.playerAttacks];
  return (
    <div>
      <span className="font-pixel text-[8px] text-[var(--rpg-text-secondary)]">
        Round {log.round}{totalRounds && ` / ${totalRounds}`}
      </span>
      {move && (
        <span className="ml-2 text-[var(--rpg-text-primary)]">
          {move.entryType === 'exhausted' ? 'Exhausted' : move.actionLabel}
        </span>
      )}
      {log.telegraphs.map(({ mobId, mobName, actionLabel }) => (
        <div key={mobId} className="font-bold text-[var(--rpg-red-light)]">
          {splitEncounterMobDisplayName(mobName).name} prepares {actionLabel}!
        </div>
      ))}
    </div>
  );
}
