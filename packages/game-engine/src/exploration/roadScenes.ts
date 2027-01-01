import type { RoadScenePlace } from '@pocketrealm/shared';

export interface RoadSceneConditions {
  key: string;
  /** Both places without one. */
  place: RoadScenePlace | null;
  /** The names of the zones where it can happen. Every wild zone without any. */
  zones: readonly string[];
  /** The decision in another scene that this one follows from. */
  after: { scene: string; option: string } | null;
}

/** A scene that the player already knows. */
export interface MetRoadScene {
  sceneKey: string;
  times: number;
  metAt: Date;
  /** The option of the last time. */
  choice: string | null;
  chosenAt: Date | null;
}

/**
 * The scenes that this player can meet here now. What follows from an earlier decision comes before everything else, and
 * only once for each decision. Of the others, those come first that the player has met least often.
 */
export function findPossibleRoadScenes<Scene extends RoadSceneConditions>(
  scenes: readonly Scene[],
  met: readonly MetRoadScene[],
  here: { place: RoadScenePlace; zoneName: string },
): Scene[] {
  const known = new Map(met.map((scene) => [scene.sceneKey, scene]));
  const fitting = scenes.filter(({ place, zones }) =>
    (place === null || place === here.place) && (zones.length === 0 || zones.includes(here.zoneName)));

  const consequences = fitting.filter(({ key, after }) => {
    const decision = after && known.get(after.scene);
    if (!decision?.chosenAt || decision.choice !== after?.option) return false;
    const last = known.get(key);
    return !last || last.metAt < decision.chosenAt;
  });
  if (consequences.length > 0) return consequences;

  const independent = fitting.filter(({ after }) => !after);
  const timesMet = ({ key }: Scene) => known.get(key)?.times ?? 0;
  const fewest = Math.min(...independent.map(timesMet));
  return independent.filter((scene) => timesMet(scene) === fewest);
}
