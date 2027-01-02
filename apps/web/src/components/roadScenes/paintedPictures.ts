import { PixelCanvas, chance, ramp } from '../combat/animations/pixelCanvas';
import { COLOURS } from '../combat/animations/sprites.constants';
import type { Picture } from './roadScenes.types';

const INK = ramp('140d18')[0];

function painted(width: number, height: number, paint: (canvas: PixelCanvas) => void): Picture {
  const canvas = new PixelCanvas(width, height);
  paint(canvas);
  return {
    width, height, pixels: new Uint32Array(canvas.bytes.buffer), foot: { x: width / 2, y: height }, looks: -1,
  };
}

/** What is too simple to be drawn by hand. */
export const PAINTED: Readonly<Record<string, () => Picture>> = {
  /** Only a place, for smoke or for somebody who is not seen. */
  nothing: () => painted(1, 1, () => undefined),
  /** Long enough to lie on two barrels. */
  plank: () => painted(66, 6, (canvas) => {
    for (let column = 0; column < 66; column++) {
      for (let row = 0; row < 6; row++) {
        const isRim = row === 0 || row === 5 || column === 0 || column === 65;
        canvas.dot(column, row, isRim ? INK : COLOURS.wood[row < 2 ? 1 : chance(column * 3 + row) > 0.8 ? 3 : 2]);
      }
    }
  }),
  pea: () => painted(7, 7, (canvas) => {
    canvas.disc({ x: 3, y: 3 }, 3.5, INK);
    canvas.disc({ x: 3, y: 3 }, 2.4, COLOURS.nature[1]);
    canvas.dot(2, 2, COLOURS.nature[0]);
  }),
};
