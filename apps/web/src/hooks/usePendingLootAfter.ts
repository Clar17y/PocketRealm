import { useEffect, useRef } from 'react';

/**
 * Lets the player choose what to keep of loot that has no room in the backpack, but only once they have seen how
 * the fight ends and what they have found.
 */
export function usePendingLootAfter(
  isWaiting: boolean,
  sessionId: string | null,
  onPendingLoot: (sessionId: string) => void,
) {
  const open = useRef(onPendingLoot);
  useEffect(() => {
    open.current = onPendingLoot;
  });
  useEffect(() => {
    if (!isWaiting || !sessionId) return;
    // Also when the player goes to another screen in the meantime.
    return () => open.current(sessionId);
  }, [isWaiting, sessionId]);
}
