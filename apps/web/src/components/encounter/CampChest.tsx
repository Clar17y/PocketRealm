import { chestImageSrc } from '@/lib/assets';
import type { Rarity } from '@/lib/rarity';
import { cn } from '@/lib/utils';

interface CampChestProps {
  rarity: Rarity;
  isOpen: boolean;
  onOpen: () => void;
}

/**
 * The chest that the monsters of a camp have guarded. It reaches up to the hero's knees.
 * Its picture has half as many pixels as the hero's, so at half the size they are equally large.
 */
export function CampChest({ rarity, isOpen, onOpen }: CampChestProps) {
  return (
    <div className="flex w-full justify-center self-end pb-2">
      <div className="relative size-24 shrink-0">
        {isOpen && (
          <div className="absolute -inset-12 bottom-0 overflow-hidden">
            <div className="chest-shine aspect-square" />
          </div>
        )}
        <div className="absolute inset-x-1 -bottom-1 h-3 rounded-[50%] bg-black/60" />
        {/*
          Only for the finger. The button below the stage does the same for everybody.
          The hero's picture is wider than the hero, so the chest has to lie above it.
        */}
        <img
          src={chestImageSrc(rarity, isOpen)}
          alt=""
          onClick={isOpen ? undefined : onOpen}
          className={cn('chest-drop absolute inset-0 z-20 size-full image-rendering-pixelated', !isOpen && 'cursor-pointer')}
        />
      </div>
    </div>
  );
}
