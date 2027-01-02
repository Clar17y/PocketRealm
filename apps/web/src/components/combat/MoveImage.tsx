import type { WornGear } from '@pocketrealm/shared';
import { moveImageSrc } from '@/lib/assets';
import { cn } from '@/lib/utils';
import { weaponKind } from './animations/moveLooks';
import type { WeaponKind } from './animations/moveLooks';
import { useHeroGear } from './HeroFigure';

const WEAPON_PICTURES: Partial<Record<WeaponKind, 'bow' | 'staff'>> = { bow: 'bow', crossbow: 'bow', staff: 'staff' };

interface MoveImageProps {
  actionId: string;
  /** What another player wears who makes the move. Without it, the move is the hero's own. */
  gear?: WornGear;
  className?: string;
}

/** The picture of a combat move. Its name stands beside it, or in the caption of the stage. */
export function MoveImage({ actionId, gear, className }: MoveImageProps) {
  const heroGear = useHeroGear();
  const weapon = WEAPON_PICTURES[weaponKind((gear ?? heroGear).main_hand)];
  return <img src={moveImageSrc(actionId, weapon)} alt="" className={cn('shrink-0 object-contain image-rendering-pixelated', className)} />;
}
