import { TEMPLATE_BONUS } from './templateBonus.constants';

interface TemplateBonusNoteProps {
  /** The player has made a decision of their own in this fight. */
  byHand: boolean;
  place: 'room' | 'floor';
}

export function TemplateBonusNote({ byHand, place }: TemplateBonusNoteProps) {
  return (
    <p>
      {byHand
        ? `You fight by hand, so this ${place} pays its ordinary loot.`
        : `Your template still earns ${TEMPLATE_BONUS}. A move, a target or another template gives that up.`}
    </p>
  );
}
