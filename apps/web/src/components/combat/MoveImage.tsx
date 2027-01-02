import { moveImageSrc } from '@/lib/assets';
import { cn } from '@/lib/utils';

/** The picture of a combat move. Its name stands beside it, or in the caption of the stage. */
export function MoveImage({ actionId, className }: { actionId: string; className?: string }) {
  return <img src={moveImageSrc(actionId)} alt="" className={cn('shrink-0 object-contain image-rendering-pixelated', className)} />;
}
