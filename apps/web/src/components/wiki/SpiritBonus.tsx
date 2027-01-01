import { FormulaBlock } from './FormulaBlock';
import { GameNumber } from './GameNumber';
import { GameRule } from './GameRule';

const { Var, Const, Op } = FormulaBlock;

interface SpiritBonusProps {
  name: 'CHARACTER_CONSTANTS.STAMINA_AND_MANA_PER_SPIRIT' | 'CHARACTER_CONSTANTS.REGEN_PER_SPIRIT';
}

/** What the Spirit attribute adds to a formula for stamina or mana. */
export function SpiritBonus({ name }: SpiritBonusProps) {
  return (
    <GameRule name={name}>
      {' '}<Op>+</Op> <Var>spiritAttribute</Var> <Op>*</Op>{' '}
      <Const><GameNumber name={name} /></Const>
    </GameRule>
  );
}
