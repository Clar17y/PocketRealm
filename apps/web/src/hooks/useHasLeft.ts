import { useEffect, useRef } from 'react';

/** Whether the player has gone to another screen. The answer to a request can come after that. */
export function useHasLeft() {
  const hasLeft = useRef(false);
  useEffect(() => {
    hasLeft.current = false;
    return () => { hasLeft.current = true; };
  }, []);
  return hasLeft;
}
