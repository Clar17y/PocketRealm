'use client';

import { cumulativeProbability } from '@pocketrealm/game-engine';
import { EXPLORATION_CONSTANTS, WORLD_EVENT_CONSTANTS } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';

const TURN_COUNTS = [
  EXPLORATION_CONSTANTS.MIN_EXPLORATION_TURNS,
  250,
  500,
  1000,
  EXPLORATION_CONSTANTS.MAX_EXPLORATION_TURNS,
];

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

/** Chance of at least one discovery of each kind, with the per-turn chances that the server uses now. */
export function DiscoveryTable() {
  const numbers = useGameNumbers();
  const sceneRate = numbers['EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN'];
  const rates = [
    { label: 'Ambush', rate: numbers['EXPLORATION_CONSTANTS.AMBUSH_CHANCE_PER_TURN'] },
    { label: 'Encounter Site', rate: numbers['EXPLORATION_CONSTANTS.ENCOUNTER_SITE_CHANCE_PER_TURN'] },
    { label: 'Resource Node', rate: numbers['EXPLORATION_CONSTANTS.RESOURCE_NODE_CHANCE'] },
    { label: 'Hidden Cache', rate: numbers['EXPLORATION_CONSTANTS.HIDDEN_CACHE_CHANCE'] },
    { label: 'World Event', rate: WORLD_EVENT_CONSTANTS.EVENT_DISCOVERY_CHANCE_PER_TURN },
    ...(sceneRate > 0 ? [{ label: 'Road Scene', rate: sceneRate }] : []),
  ];

  return (
    <table className="wiki-table">
      <thead>
        <tr>
          <th>Turns</th>
          {rates.map((r) => (
            <th key={r.label}>{r.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {TURN_COUNTS.map((n) => (
          <tr key={n}>
            <td>{n.toLocaleString()}</td>
            {rates.map((r) => (
              <td key={r.label}>{pct(cumulativeProbability(r.rate, n))}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
