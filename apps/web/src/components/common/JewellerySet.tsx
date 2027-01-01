'use client';

import { countWornPieces, findJewellerySet, getJewellerySetBonus, JEWELLERY_SET_CONSTANTS } from '@pocketrealm/shared';
import { useGameNumbers } from '@/hooks/useGameNumbers';
import { formatStats } from '@/lib/statFormat';

const { SMALL_BONUS_PIECES, BIG_BONUS_PIECES } = JEWELLERY_SET_CONSTANTS;
const ACTIVE = 'text-[var(--rpg-green-light)]';

interface JewellerySetProps {
  itemName: string;
  /** The names of all worn pieces that are not broken. */
  wornNames?: readonly string[];
}

/** The set that a piece of jewellery belongs to. What the player has of it is green. */
export function JewellerySet({ itemName, wornNames = [] }: JewellerySetProps) {
  const gameNumbers = useGameNumbers();
  const set = findJewellerySet(itemName, gameNumbers);
  if (!set) return null;

  const worn = countWornPieces(set, wornNames);
  const bonuses = [
    { pieces: SMALL_BONUS_PIECES, isActive: worn >= SMALL_BONUS_PIECES && worn < BIG_BONUS_PIECES },
    { pieces: BIG_BONUS_PIECES, isActive: worn >= BIG_BONUS_PIECES },
  ];

  return (
    <div className="space-y-1 text-xs text-[var(--rpg-text-secondary)]">
      <div className="font-semibold text-[var(--rpg-gold)]">{set.name} set</div>
      {bonuses.map(({ pieces, isActive }) => (
        <div key={pieces} className={isActive ? ACTIVE : undefined}>
          {pieces} pieces: {formatStats(getJewellerySetBonus(set, pieces, gameNumbers))}
        </div>
      ))}
      <ul className="flex flex-wrap gap-x-3">
        {set.pieces.map((name) => (
          <li key={name} className={wornNames.includes(name) ? ACTIVE : undefined}>{name}</li>
        ))}
      </ul>
    </div>
  );
}
