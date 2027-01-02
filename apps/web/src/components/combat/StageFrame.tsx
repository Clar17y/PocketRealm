import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface StageFrameProps {
  /** Above the scene: where the fight is */
  header?: ReactNode;
  /** Below it: what happens, and what the player can do */
  caption?: ReactNode;
  children: ReactNode;
}

/** What every fight has around its scene. */
export function StageFrame({ header, caption, children }: StageFrameProps) {
  return (
    <section
      aria-label="Fight"
      className="fight-stage @container relative isolate overflow-hidden rounded-lg border border-[var(--rpg-border)] bg-[var(--rpg-background)]"
    >
      {header && (
        <div className="border-b border-black/60 bg-[var(--rpg-surface)]/90 px-3 py-2">{header}</div>
      )}
      {children}
      {caption && (
        <div
          aria-live="polite"
          className="flex min-h-14 items-center justify-center gap-2 border-t border-black/60 bg-[var(--rpg-surface)]/90 px-3 py-1 text-center text-sm"
        >
          {caption}
        </div>
      )}
    </section>
  );
}

/** The place where a fight is. `className` says which part of the picture is seen. */
export function StageBackdrop({ src, className }: { src: string; className: string }) {
  return (
    <div
      className={cn('absolute inset-0 -z-10 bg-cover', className)}
      style={{ backgroundImage: `linear-gradient(#0009, #0000 40%, #0000 75%, #0009), url(${src})` }}
    />
  );
}
