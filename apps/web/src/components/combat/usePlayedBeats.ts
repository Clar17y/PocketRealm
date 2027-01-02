import { useState } from 'react';
import type { StageBeat } from './fightStageUtils';

/**
 * The beats that the stage plays itself. When somebody comes back to a fight, that begins with the last one: the
 * numbers of those before have risen long ago.
 */
export function usePlayedBeats(beats: readonly StageBeat[]): readonly StageBeat[] {
  const lastKey = beats.at(-1)?.key;
  const [firstKey, setFirstKey] = useState(lastKey);
  // Nothing has played yet, or another fight has begun.
  const isNew = firstKey === undefined || lastKey === undefined || lastKey < firstKey;
  if (isNew && firstKey !== lastKey) setFirstKey(lastKey);
  return beats.filter(({ key }) => firstKey !== undefined && key >= firstKey);
}
