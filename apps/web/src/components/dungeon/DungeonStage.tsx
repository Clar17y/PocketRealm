import { formatEncounterMobDisplayName, mobBaseName } from '@pocketrealm/shared';
import type { EncounterMobSnapshot } from '@pocketrealm/shared';
import { FightStage } from '@/components/combat/FightStage';
import type { FightStageProps } from '@/components/combat/FightStage';
import { beatsOfRounds } from '@/components/combat/fightStageUtils';
import { RoundCaption } from '@/components/combat/RoundCaption';
import { dungeonFloorImageSrc, monsterImageSrc } from '@/lib/assets';
import type { StagedFloor } from './useDungeon';

interface DungeonStageProps extends Pick<FightStageProps, 'targetId' | 'onSetTarget'> {
  stage: StagedFloor;
  /** How many rounds the player has seen */
  shownRounds: number;
  /** What stands below the scene before the first round */
  hint: string;
}

export function DungeonStage({ stage, shownRounds, hint, ...target }: DungeonStageProps) {
  const { floor, mobFamilyName, mobs, player, rounds, result } = stage;
  const shown = rounds.slice(0, shownRounds);
  const round = shown.at(-1);
  // Nothing comes after the last round, whatever has been announced in it
  const isOver = result !== null && shown.length === rounds.length;
  const telegraphs = isOver ? [] : round?.log.telegraphs ?? stage.telegraphs;

  const toFoe = (mob: EncounterMobSnapshot) => {
    const state = round?.mobStates.find(({ slot }) => slot === mob.slot);
    return {
      id: mob.mobId,
      name: formatEncounterMobDisplayName(mob, { includeRole: false }),
      role: mob.role,
      imageSrc: monsterImageSrc(mobBaseName(mob), mob.prefix),
      hp: state?.hp ?? mob.hp,
      maxHp: mob.maxHp,
      effects: state?.activeEffects,
      warning: telegraphs.find(({ mobId }) => mobId === mob.mobId),
    };
  };

  return (
    <FightStage
      backgroundSrc={dungeonFloorImageSrc(floor)}
      header={
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <h2 className="font-pixel text-sm text-[var(--rpg-gold)]">Floor {floor}</h2>
          <span className="text-xs text-[var(--rpg-text-secondary)]">{mobFamilyName}</span>
        </div>
      }
      hero={{ name: 'You', ...(round?.playerState ?? player), effects: round?.playerState.activeEffects }}
      foes={mobs.map(toFoe)}
      beats={beatsOfRounds(shown.map(({ log }) => log))}
      caption={
        <RoundCaption
          log={round?.log}
          totalRounds={result ? rounds.length : undefined}
          hint={hint}
          telegraphs={telegraphs}
        />
      }
      {...target}
    />
  );
}
