import { expect, it } from 'vitest';
import { loadPictures, poseOf } from './pictures';
import type { Pixels } from './pictures';

/** A picture whose columns have the colours 1, 2, 3 and so on. */
function columns(width: number, height: number): Pixels {
  return { width, height, pixels: Uint32Array.from({ length: width * height }, (_, index) => (index % width) + 1) };
}

it('cuts what was drawn for the scenes into its poses', async () => {
  const pictures = await loadPictures(['cart'], {}, async (src) => (src.includes('scene_cart') ? columns(12, 2) : undefined));
  const ditch = poseOf(pictures, { picture: 'cart', pose: 'ditch' })!;
  expect([ditch.width, ditch.height, ditch.foot]).toEqual([6, 2, { x: 3, y: 2 }]);
  expect([...ditch.pixels.slice(0, 6)]).toEqual([7, 8, 9, 10, 11, 12]);
  expect(poseOf(pictures, { picture: 'cart', pose: 'whole' })!.pixels[0]).toBe(1);
});

it('takes away the free space around a monster, and leaves out what does not exist', async () => {
  const wolf: Pixels = { width: 5, height: 4, pixels: new Uint32Array(20) };
  wolf.pixels.set([9, 9], 6);
  const pictures = await loadPictures(['Wolf', 'nobody'], {}, async (src) => (src.includes('wolf') ? wolf : undefined));
  expect([...pictures.keys()]).toEqual(['Wolf']);
  expect(pictures.get('Wolf')![0]).toMatchObject({ width: 2, height: 1, foot: { x: 1, y: 1 } });
});
