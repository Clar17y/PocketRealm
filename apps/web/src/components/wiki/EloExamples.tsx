'use client';

import { useGameNumbers } from '@/hooks/useGameNumbers';

type MatchResult = 'win' | 'loss' | 'draw';

interface Match {
  ratingA: number;
  ratingB: number;
  result: MatchResult;
}

const UPSET: Match = { ratingA: 800, ratingB: 1200, result: 'win' };
const EXPECTED_WIN: Match = { ratingA: 1200, ratingB: 800, result: 'win' };

const MATCHES: Match[] = [
  { ratingA: 1000, ratingB: 1000, result: 'win' },
  { ratingA: 1000, ratingB: 1000, result: 'draw' },
  { ratingA: 1000, ratingB: 1000, result: 'loss' },
  EXPECTED_WIN,
  { ratingA: 1200, ratingB: 800, result: 'loss' },
  UPSET,
  { ratingA: 800, ratingB: 1200, result: 'loss' },
  { ratingA: 1500, ratingB: 1000, result: 'win' },
  { ratingA: 1500, ratingB: 1000, result: 'loss' },
];

function rate({ ratingA, ratingB, result }: Match, kFactor: number) {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const scoreA = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
  const delta = Math.round(kFactor * (scoreA - expectedA));
  return { expectedA, delta, newRating: Math.max(0, ratingA + delta) };
}

function formatResult(result: MatchResult): string {
  if (result === 'win') return 'A wins';
  if (result === 'draw') return 'Draw';
  return 'A loses';
}

function deltaClassName(delta: number): string | undefined {
  if (delta > 0) return 'text-green-400';
  if (delta < 0) return 'text-red-400';
  return undefined;
}

/** Rating changes of nine matches, with the K-factor that the server uses now. */
export function EloExamples() {
  const { 'PVP_CONSTANTS.K_FACTOR': kFactor } = useGameNumbers();

  return (
    <>
      <table className="wiki-table">
        <thead>
          <tr>
            <th>Player A</th>
            <th>Player B</th>
            <th>Result</th>
            <th>Expected</th>
            <th>Delta</th>
            <th>New Rating</th>
          </tr>
        </thead>
        <tbody>
          {MATCHES.map((match, i) => {
            const { expectedA, delta, newRating } = rate(match, kFactor);
            return (
              <tr key={i}>
                <td>{match.ratingA}</td>
                <td>{match.ratingB}</td>
                <td>{formatResult(match.result)}</td>
                <td>{(expectedA * 100).toFixed(1)}%</td>
                <td className={deltaClassName(delta)}>
                  {delta > 0 ? '+' : ''}{delta}
                </td>
                <td>{newRating}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        Key insight: beating a 1200-rated player from 800 rating grants{' '}
        <strong>+{rate(UPSET, kFactor).delta}</strong>{' '}
        points (an upset), while beating an 800-rated player from 1200 rating
        only grants{' '}
        <strong>+{rate(EXPECTED_WIN, kFactor).delta}</strong>{' '}
        points (expected win).
      </p>
    </>
  );
}
