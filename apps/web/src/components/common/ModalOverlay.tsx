'use client';

import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

interface ModalOverlayProps {
  children: ReactNode;
  opacity?: 40 | 60 | 70 | 80 | 90;
  /** At the bottom it leaves the top of the screen in view. */
  placement?: 'center' | 'bottom';
  onClose?: () => void;
}

const opacityClass = {
  40: 'bg-black/40',
  60: 'bg-black/60',
  70: 'bg-black/70',
  80: 'bg-black/80',
  90: 'bg-black/90',
} as const;

const placementClass = {
  center: 'items-center p-4',
  bottom: 'items-end',
} as const;

export function ModalOverlay({ children, opacity = 70, placement = 'center', onClose }: ModalOverlayProps) {
  const overlay = (
    <div
      className={cn('fixed inset-0 z-50 flex justify-center', placementClass[placement], opacityClass[opacity])}
      onClick={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      {children}
    </div>
  );

  if (typeof document === 'undefined') return overlay;
  return createPortal(overlay, document.body);
}
