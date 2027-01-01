import { useEffect, useRef } from 'react';

/** For both elements: the header and the menu at the bottom must not cover them. */
export const CLEAR_OF_BARS = 'scroll-mt-20 scroll-mb-[calc(var(--rpg-bottom-nav-offset)_+_1rem)]';

/**
 * Scrolls to the stage while a fight goes on and to its result once the player has to read it.
 * On a phone one of them is usually behind the menu otherwise.
 */
export function useFightInView(state: string, isResultShown: boolean) {
  const stageRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const shown = isResultShown ? resultRef : stageRef;
    shown.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [state, isResultShown]);

  return { stageRef, resultRef };
}
