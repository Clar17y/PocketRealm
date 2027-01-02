import { PixelCanvas, chance, ramp } from '../combat/animations/pixelCanvas';
import { COLOURS } from '../combat/animations/sprites.constants';
import type { Picture } from './roadScenes.types';

const INK = ramp('140d18')[0];
const ROPE = ramp('e8cf98 b08a50 6e5230');
const DARKNESS = ramp('2a1c1c 170f12 0a0709');
const STONE = ramp('a8a8b0 7c7c88 54545f 34343e');
const PAPER = ramp('fff6dc d8c8a0');

function painted(width: number, height: number, paint: (canvas: PixelCanvas) => void): Picture {
  const canvas = new PixelCanvas(width, height);
  paint(canvas);
  return {
    width, height, pixels: new Uint32Array(canvas.bytes.buffer), foot: { x: width / 2, y: height }, looks: -1,
  };
}

/** An ellipse that fills the picture, with the colour for every place in it, from -1 to 1. */
function oval(width: number, height: number, paintOf: (x: number, y: number) => number): Picture {
  return painted(width, height, (canvas) => {
    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        const x = ((column + 0.5) / width) * 2 - 1;
        const y = ((row + 0.5) / height) * 2 - 1;
        if (x * x + y * y <= 1) canvas.dot(column, row, paintOf(x, y));
      }
    }
  });
}

/** What is too simple to be drawn by hand. */
export const PAINTED: Readonly<Record<string, () => Picture>> = {
  /** Only a place, for a fire or for somebody who is not seen. */
  nothing: () => painted(1, 1, () => undefined),
  /** A hole in the ground. Its foot is at the front rim. */
  pit: () => oval(56, 13, (x, y) => (x * x + y * y > 0.78 ? INK : DARKNESS[y < -0.35 ? 0 : y < 0.2 ? 1 : 2])),
  /** Across the road, so that the near end is lower. */
  rope: () => painted(34, 30, (canvas) => {
    for (const [x, top, height] of [[3, 12, 17], [30, 2, 15]]) {
      for (let row = 0; row < height; row++) {
        for (let column = -2; column <= 2; column++) {
          const isRim = Math.abs(column) === 2 || row === 0 || row === height - 1;
          canvas.dot(x + column, top + row, isRim ? INK : COLOURS.wood[column < 0 ? 1 : 2]);
        }
      }
    }
    for (let step = 0; step <= 27; step++) {
      const share = step / 27;
      const y = 17 - share * 11 + Math.sin(share * Math.PI) * 4;
      canvas.dot(3 + step, y - 1, INK);
      canvas.dot(3 + step, y, ROPE[step % 3 === 0 ? 2 : 0]);
      canvas.dot(3 + step, y + 1, ROPE[step % 3 === 1 ? 2 : 1]);
      canvas.dot(3 + step, y + 2, INK);
    }
  }),
  /** Long enough to lie on two barrels. */
  plank: () => painted(66, 6, (canvas) => {
    for (let column = 0; column < 66; column++) {
      for (let row = 0; row < 6; row++) {
        const isRim = row === 0 || row === 5 || column === 0 || column === 65;
        canvas.dot(column, row, isRim ? INK : COLOURS.wood[row < 2 ? 1 : chance(column * 3 + row) > 0.8 ? 3 : 2]);
      }
    }
  }),
  /** Flat, so that something can lie under it. */
  slab: () => oval(38, 11, (x, y) => (
    x * x + y * y > 0.8 ? INK : STONE[Math.min(3, Math.floor((y + 1) * 1.6 + chance(Math.round(x * 20)) * 0.9))]
  )),
  pea: () => oval(7, 7, (x, y) => (x * x + y * y > 0.7 ? INK : COLOURS.nature[x + y < -0.2 ? 0 : 1])),
  paper: () => painted(9, 11, (canvas) => {
    for (let row = 0; row < 11; row++) {
      for (let column = 0; column < 9; column++) {
        const isRim = row === 0 || row === 10 || column === 0 || column === 8;
        canvas.dot(column, row, isRim ? INK : PAPER[row % 2 === 0 && column > 1 && column < 7 ? 1 : 0]);
      }
    }
  }),
};
