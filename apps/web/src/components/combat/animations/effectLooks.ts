import type { Look } from './animations.types';
import { aura, cloud, debris, flames, rising } from './parts';
import { bubble, COLOURS, SPRITES } from './sprites.constants';

const { fire, shadow, venom, nature } = COLOURS;

/** What an effect does is over before the next attack of the same round lands. */
function onItself(...parts: Look['parts']): Look {
  return { stance: 'stay', landsMs: 80, parts };
}

/** What goes on by itself, round after round, by words in its name. The first that fits counts. */
const EFFECTS: [words: RegExp, look: Look][] = [
  [/burn|fire|flame/, onItself([0, 620, flames(fire, 24)])],
  [/poison|venom|acid|spore|plague/, onItself(
    [0, 560, cloud(venom.slice(1), 13, { drift: 8 })],
    [0, 700, rising(bubble(venom), 5)],
  )],
  [/regenerat|heal|mend/, onItself([0, 700, aura(nature)], [0, 800, rising(SPRITES.cross, 5)])],
  [/mark|curse|shadow|soul/, onItself([0, 620, cloud(shadow.slice(1), 15, { drift: 8 })])],
  [/stagger|pinned/, onItself([0, 1000, rising(SPRITES.star, 6)])],
];
const BLEEDING = onItself([0, 620, debris([SPRITES.drop], 5, 14, { up: 0.42, height: 12 })]);

export function effectLook(name: string): Look {
  const words = name.toLowerCase();
  return EFFECTS.find(([pattern]) => pattern.test(words))?.[1] ?? BLEEDING;
}
