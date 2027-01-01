import type { ReactNode } from 'react';

interface ReminderBannerProps {
  onClick: () => void;
  children: ReactNode;
}

/** Something that still waits for the player, above the screen's own content. */
export function ReminderBanner({ onClick, children }: ReminderBannerProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mb-3 w-full p-2 rounded-lg bg-[var(--rpg-gold)]/10 border border-[var(--rpg-gold)] text-[var(--rpg-gold)] text-sm text-center hover:bg-[var(--rpg-gold)]/20 transition-colors"
    >
      {children}
    </button>
  );
}
