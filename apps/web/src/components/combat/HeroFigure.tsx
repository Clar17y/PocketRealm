'use client';

import { createContext, forwardRef, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { EquipmentSlot, WornGear } from '@pocketrealm/shared';
import { heroGearSrc } from '@/lib/assets';
import { cn } from '@/lib/utils';

/** The frames of every picture in public/assets/hero, from left to right. */
const POSES = ['stand', 'strike', 'guard'] as const;
export type HeroPose = (typeof POSES)[number];

/** Which part of the picture shows a pose. */
export function posePosition(pose: HeroPose): string {
  return `${(POSES.indexOf(pose) / (POSES.length - 1)) * 100}% 0`;
}

/** From front to back. An empty slot shows the linen clothes under the armour, if it has any. */
export const LAYERS: { slot: EquipmentSlot | 'body'; empty?: string }[] = [
  { slot: 'off_hand' },
  { slot: 'head', empty: 'linen head' },
  { slot: 'gloves', empty: 'linen gloves' },
  { slot: 'belt' },
  { slot: 'chest', empty: 'linen chest' },
  { slot: 'boots', empty: 'linen boots' },
  { slot: 'legs', empty: 'linen legs' },
  { slot: 'body', empty: 'body' },
  { slot: 'main_hand' },
];

const HeroGearContext = createContext<WornGear>({});

interface HeroGearProviderProps {
  equipment: { slot: string; item: { template: { name: string } } | null }[];
  children: ReactNode;
}

/** Tells every fight on the page what the player wears. */
export function HeroGearProvider({ equipment, children }: HeroGearProviderProps) {
  const gear = useMemo<WornGear>(
    () => Object.fromEntries(equipment.map(({ slot, item }) => [slot, item?.template.name])),
    [equipment],
  );
  return <HeroGearContext.Provider value={gear}>{children}</HeroGearContext.Provider>;
}

export function useHeroGear(): WornGear {
  return useContext(HeroGearContext);
}

interface HeroFigureProps {
  gear: WornGear;
  pose: HeroPose;
  className?: string;
}

/**
 * A player in what they wear. The box around it has the size of a monster's picture, 64 art pixels,
 * and the figure stands in its lower left corner: weapons reach beyond the top and the right.
 */
export const HeroFigure = forwardRef<HTMLDivElement, HeroFigureProps>(function HeroFigure({ gear, pose, className }, ref) {
  const names = LAYERS.flatMap(({ slot, empty }) => (slot === 'body' ? empty : gear[slot] ?? empty) ?? []);
  return (
    <div
      ref={ref}
      className={cn('absolute bottom-0 left-0 h-[125%] w-[150%] image-rendering-pixelated', className)}
      style={{
        backgroundImage: names.map((name) => `url(${heroGearSrc(name)})`).join(', '),
        backgroundSize: `${POSES.length * 100}% 100%`,
        backgroundPosition: posePosition(pose),
      }}
    />
  );
});
