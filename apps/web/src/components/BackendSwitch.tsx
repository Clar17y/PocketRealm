'use client';

import { useIsHydrated } from '@/hooks/useIsHydrated';
import { BACKENDS, findBackend } from '@/lib/backends';

/** Names the backend of this website and links to the same page on the others. Empty on any other host. */
export function BackendSwitch() {
  const isHydrated = useIsHydrated();
  const current = isHydrated ? findBackend(window.location.hostname) : undefined;

  if (!current) return null;

  return (
    <details
      className="relative text-[11px] leading-4"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) {
          event.currentTarget.open = false;
        }
      }}
    >
      <summary className="flex cursor-pointer gap-1 whitespace-nowrap text-[var(--rpg-text-secondary)] transition-colors hover:text-[var(--rpg-gold)] [&::-webkit-details-marker]:hidden">
        Backend: {current.name}
        <span aria-hidden="true">▾</span>
      </summary>
      {/* Focusable because Safari doesn't focus a clicked link, and the blur would close the list before the click. */}
      <nav
        aria-label="Backends"
        tabIndex={-1}
        className="absolute left-0 top-full z-50 mt-1 min-w-full overflow-hidden rounded-lg border border-[var(--rpg-border)] bg-[var(--rpg-surface)] text-sm shadow-lg outline-none"
      >
        {BACKENDS.map((backend) => (
          <a
            key={backend.host}
            href={`https://${backend.host}${window.location.pathname}`}
            aria-current={backend === current ? 'true' : undefined}
            className={`block px-3 py-2 transition-colors hover:bg-[var(--rpg-background)] ${backend === current ? 'text-[var(--rpg-gold)]' : 'text-[var(--rpg-text-primary)]'}`}
          >
            {backend.name}
          </a>
        ))}
      </nav>
    </details>
  );
}
