import { ramp } from '../combat/animations/pixelCanvas';
import type { Ramp, Sprite } from '../combat/animations/pixelCanvas';
import { COLOURS, SPRITES } from '../combat/animations/sprites.constants';
import { INK } from './pixelText';

/** What is so small that letters draw it. The letters a, b, c, d go from light to dark. */
function small(rows: readonly string[], [a, b, c, d]: Ramp): Sprite {
  return { rows, colours: { k: INK, a, b, c, d: d ?? c } };
}

const ROUND = ['.kkk.', 'kabck', 'kbbck', 'kbcdk', '.kkk.'];

/** A coin that turns. */
export const COINS: readonly Sprite[] = [
  ROUND,
  ['.kk.', 'kabk', 'kbck', 'kcdk', '.kk.'],
  ['.k.', 'kak', 'kbk', 'kck', '.k.'],
].map((rows) => small(rows, COLOURS.gold));

/** The same twice as large, beside a number. */
export const LARGE_COIN = small(ROUND.flatMap((row) => {
  const wide = [...row].map((letter) => letter + letter).join('');
  return [wide, wide];
}), COLOURS.gold);

export const HOURGLASS = small([
  'kkkkkkkkk', '.kacccak.', '.kacccak.', '..kacak..', '...kck...', '..kacak..', '.kaacaak.', '.kacccak.', 'kkkkkkkkk',
], ramp('cdeeff ffffff ffd75a'));

export const BERRY = small(ROUND, ramp('a8b8ff 5a5ac8 332c78 1c1848'));
export const SOUP = small(ROUND, ramp('fff0b0 ffb04a d8742a 8a4218'));
export const SPARK = small(['.b.', 'bab', '.b.'], ramp('fff8c8 ffb43c e2410f'));
export const GEAR = small(['.kbk.', 'kbabk', 'ba.cb', 'kbcbk', '.kbk.'], COLOURS.steel);

export const LETTER = small(['kkkkkk', 'kaaaak', 'kabbak', 'kaaaak', 'kabbak', 'kaaaak', 'kkkkkk'], ramp('fff6dc d8c8a0 b0a080'));

/** A leaf that has fallen from its tree long ago. */
export const DRY_LEAF: Sprite = small(SPRITES.leaf.rows, ramp('f0a050 c8642c 8a3a1c 5a2416'));

/** A drop of water. */
export const DROP: Sprite = {
  rows: SPRITES.drop.rows,
  colours: { k: COLOURS.water[3], a: COLOURS.water[0], b: COLOURS.water[1], c: COLOURS.water[2] },
};
