import type { WornGear } from '@pocketrealm/shared';
import { heroGearSrc, itemImageSrc, monsterImageSrc, sceneImageSrc } from '@/lib/assets';
import { dressHero, HERO_POSES, heroLayers } from './heroPictures';
import { PAINTED } from './paintedPictures';
import { SCENE_PICTURES } from './pictures.constants';
import type { Actor, Picture, Pictures } from './roadScenes.types';

/** A picture file as plain pixels. */
export interface Pixels {
  width: number;
  height: number;
  pixels: Uint32Array;
}

/** Reads a picture, whose art pixels are so many pixels wide, or nothing if there is none. */
export type Reader = (src: string, pixelSize: number) => Promise<Pixels | undefined>;

/** The pose of somebody, as it was drawn or put together. */
export function poseOf(pictures: Pictures, { picture, pose }: Pick<Actor, 'picture' | 'pose'>): Picture | undefined {
  const poses = pictures.get(picture);
  const names = picture === 'hero' ? HERO_POSES : SCENE_PICTURES[picture]?.poses;
  return poses?.[Math.max(0, names?.indexOf(pose) ?? 0)];
}

/** Cuts a strip into its poses. Everybody stands on the lower edge, in the middle. */
function cutPoses({ width, height, pixels }: Pixels, count: number): Picture[] {
  const wide = width / count;
  return Array.from({ length: count }, (_, pose) => {
    const own = new Uint32Array(wide * height);
    for (let y = 0; y < height; y++) {
      own.set(pixels.subarray(y * width + pose * wide, y * width + (pose + 1) * wide), y * wide);
    }
    return { width: wide, height, pixels: own, foot: { x: Math.floor(wide / 2), y: height }, looks: -1 };
  });
}

/** Monsters and items have free space around them. */
function trim({ width, height, pixels }: Pixels): Picture {
  let [left, top, right, bottom] = [width, height, 0, 0];
  pixels.forEach((pixel, index) => {
    if (!pixel) return;
    const [x, y] = [index % width, Math.floor(index / width)];
    [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
  });
  const size = { width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  const own = new Uint32Array(size.width * size.height);
  for (let y = 0; y < size.height; y++) {
    const from = (top + y) * width + left;
    own.set(pixels.subarray(from, from + size.width), y * size.width);
  }
  return { ...size, pixels: own, foot: { x: Math.floor(size.width / 2), y: size.height }, looks: -1 };
}

async function loadPoses(name: string, gear: WornGear, read: Reader): Promise<readonly Picture[] | undefined> {
  if (PAINTED[name]) return [PAINTED[name]()];
  if (name === 'hero') {
    const layers = await Promise.all(heroLayers(gear).map(async ({ slot, name: item }) => {
      const strip = await read(heroGearSrc(item), 1);
      return strip ? [{ slot, pixels: strip.pixels }] : [];
    }));
    return dressHero(layers.flat());
  }
  const drawn = SCENE_PICTURES[name];
  if (drawn) {
    const strip = await read(sceneImageSrc(name), 1);
    return strip && cutPoses(strip, drawn.poses.length);
  }
  const [kind, item] = name.split(':');
  const picture = await read(item ? itemImageSrc(item, kind) : monsterImageSrc(name), 2);
  return picture && [trim(picture)];
}

/** Loads everybody who appears. What doesn't exist is left out, and the scene goes on without it. */
export async function loadPictures(names: Iterable<string>, gear: WornGear, read: Reader): Promise<Map<string, readonly Picture[]>> {
  const all = await Promise.all([...new Set(names)].map(async (name) => {
    const poses = await loadPoses(name, gear, read);
    return poses ? [[name, poses] as const] : [];
  }));
  return new Map(all.flat());
}

/** Reads a picture with the means of the browser. */
export const readInBrowser: Reader = async (src, pixelSize) => {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    return undefined;
  }
  const width = Math.round(image.naturalWidth / pixelSize);
  const height = Math.round(image.naturalHeight / pixelSize);
  const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');
  if (!context) return undefined;
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, width, height);
  const pixels = new Uint32Array(context.getImageData(0, 0, width, height).data.buffer);
  // Every pixel is there or not. The edges of some pictures are neither.
  return { width, height, pixels: pixels.map((pixel) => (pixel >>> 24 < 128 ? 0 : pixel)) };
};
