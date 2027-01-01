'use client';

import { getJewellerySetBonus, JEWELLERY_SET_CONSTANTS, JEWELLERY_SETS } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import { formatStats } from '@/lib/statFormat';

const PIECES_FOR_A_BONUS = [JEWELLERY_SET_CONSTANTS.SMALL_BONUS_PIECES, JEWELLERY_SET_CONSTANTS.BIG_BONUS_PIECES];

/** The pieces of every jewellery set, and the bonuses as the server uses them now. */
export function JewellerySetTable() {
  const gameNumbers = useGameNumbers();

  return (
    <table className="wiki-table">
      <thead>
        <tr>
          <th>Set</th>
          {PIECES_FOR_A_BONUS.map((pieces) => (
            <th key={pieces}>{pieces} Pieces</th>
          ))}
          <th>Rings, Necklaces, and Charms</th>
        </tr>
      </thead>
      <tbody>
        {JEWELLERY_SETS.map((set) => (
          <tr key={set.name}>
            <td>{set.name}</td>
            {PIECES_FOR_A_BONUS.map((pieces) => (
              <td key={pieces}>{formatStats(getJewellerySetBonus(set, pieces, gameNumbers))}</td>
            ))}
            <td>{set.pieces.join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
