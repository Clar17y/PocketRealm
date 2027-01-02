import { useEffect, useRef, useState } from 'react';
import { healthSteps } from './beatTiming';
import type { TimedBeat } from './beatTiming';

/**
 * The health that the stage shows for each fighter. It falls and rises with the blows and heals of the latest beat,
 * not before they land.
 */
export function useStageHealth(
  fighters: readonly { id: string; hp: number }[],
  beat: TimedBeat | undefined,
  pace: number,
): (id: string) => number {
  const given = new Map(fighters.map(({ id, hp }) => [id, hp]));
  const [shown, setShown] = useState<ReadonlyMap<string, number>>(given);
  const lastRef = useRef(given);

  useEffect(() => {
    const before = lastRef.current;
    lastRef.current = given;

    // Whoever plays faster than the blows land goes on from where the last beat ended.
    const start = new Map(given);
    const changes = new Map<number, [id: string, hp: number][]>();
    for (const [id, to] of given) {
      const from = before.get(id) ?? to;
      const steps = healthSteps(beat, id, from, to);
      if (steps.length > 0) start.set(id, from);
      for (const { at, hp } of steps) changes.set(at, [...changes.get(at) ?? [], [id, hp]]);
    }
    setShown(start);
    const timers = [...changes].map(([at, landed]) => (
      setTimeout(() => setShown((current) => new Map([...current, ...landed])), at * pace)
    ));
    return () => timers.forEach(clearTimeout);
    // The health only counts when it or the beat changes, not with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat?.key, [...given].join()]);

  return (id) => shown.get(id) ?? given.get(id) ?? 0;
}
