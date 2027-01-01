/** The distances from a figure to the left, right and lower edge of its picture, from 0 to 1. */
export interface SpriteGround {
  left: number;
  right: number;
  bottom: number;
}

const HALF_SOLID = 128;

/** Finds the figure in the pixels of a picture, four values each, of which the last says how solid it is. */
export function findGround(pixels: Uint8ClampedArray, width: number, height: number): SpriteGround | null {
  let first = width;
  let last = -1;
  let lowest = -1;
  for (let index = 0; index < width * height; index++) {
    if (pixels[index * 4 + 3] < HALF_SOLID) continue;
    first = Math.min(first, index % width);
    last = Math.max(last, index % width);
    lowest = Math.floor(index / width);
  }
  return lowest < 0 ? null : {
    left: first / width,
    right: (width - 1 - last) / width,
    bottom: (height - 1 - lowest) / height,
  };
}

/** Every monster stands somewhere else in its picture, a rat in the middle and a dragon at the bottom. */
export function measureGround(image: HTMLImageElement): SpriteGround | null {
  const { naturalWidth: width, naturalHeight: height } = image;
  const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
  if (!context || !width) return null;
  context.drawImage(image, 0, 0);
  return findGround(context.getImageData(0, 0, width, height).data, width, height);
}
