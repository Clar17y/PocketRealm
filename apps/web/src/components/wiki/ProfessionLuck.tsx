import { GameNumber } from './GameNumber';
import { GameRule } from './GameRule';

/** What counts as luck in crafting and gathering. */
export function ProfessionLuck() {
  return (
    <p>
      <code>luck</code> is the Luck on your equipped gear
      <GameRule name="CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK">
        {' '}plus <GameNumber name="CHARACTER_CONSTANTS.PROFESSION_LUCK_PER_LUCK" />{' '}
        per point of your Luck attribute
      </GameRule>
      .
    </p>
  );
}
