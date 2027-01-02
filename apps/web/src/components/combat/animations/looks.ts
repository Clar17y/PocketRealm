import type { WornGear } from '@pocketrealm/shared';
import type { StageMove } from '../fightStageUtils';
import type { Look } from './animations.types';
import { effectLook } from './effectLooks';
import { monsterLook } from './monsterLooks';
import { playerLook } from './moveLooks';
import { burst, rings } from './parts';
import { COLOURS } from './sprites.constants';

/** Counter and Ward let sparks fly on the side of the attacker, whatever they stop. */
const CLASH = { where: 'blocks', across: 0.12 } as const;

function clashAt(landsMs: number): Look['parts'] {
  return [
    [landsMs, landsMs + 380, burst(COLOURS.gold, 16, CLASH)],
    [landsMs, landsMs + 320, rings(COLOURS.steel, 6, 20, CLASH)],
  ];
}

/** How a move looks on the stage: a monster is known by its name, a player by what they wear. */
export function lookOf({ actionId, label, targets }: StageMove, { name, gear }: { name: string; gear?: WornGear }): Look {
  if (!actionId) return effectLook(label);
  const hasTarget = targets.length > 0;
  const look = gear
    ? playerLook(actionId, hasTarget, gear.main_hand)
    : monsterLook({ monsterName: name, moveId: actionId, label, hasTarget });
  return { ...look, parts: [...look.parts, ...clashAt(look.landsMs)] };
}
