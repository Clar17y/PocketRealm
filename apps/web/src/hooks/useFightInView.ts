import { useEffect, useRef } from 'react';

/** For both elements: nothing at the edges of the screen must cover them. The header scrolls away with the page. */
export const CLEAR_OF_BARS = [
  'scroll-mt-[calc(env(safe-area-inset-top)_+_0.5rem)]',
  'scroll-mb-[calc(var(--rpg-bottom-nav-offset)_+_var(--rpg-docked-bar-height)_+_0.5rem)]',
].join(' ');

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
