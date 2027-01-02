import { expect, it } from 'vitest';
import { PixelCanvas } from '../combat/animations/pixelCanvas';
import { being, thing } from './acts';
import { drawStage, GROUND, STAGE, viewOf } from './drawStage';
import { INK } from './pixelText';
import type { Actor, Picture, Stage } from './roadScenes.types';
import { zoneLook } from './zoneLooks.constants';

const LEFT_HALF = 0xff0000ff;
const RIGHT_HALF = 0xff00ff00;
/** 20 wide and 40 high, and looks to the left. */
const PICTURE: Picture = {
  width: 20, height: 40, foot: { x: 10, y: 40 }, looks: -1,
  pixels: Uint32Array.from({ length: 800 }, (_, index) => (index % 20 < 10 ? LEFT_HALF : RIGHT_HALF)),
};

/** The colour at a place, so far from the left and above the ground. */
function draw(actors: Record<string, Actor>, more: Partial<Stage> = {}): (x: number, up: number) => number {
  const canvas = new PixelCanvas(STAGE.width, STAGE.height);
  const stage: Stage = { actors, result: null, signs: new Set(), camera: 0, quake: 0, dusk: 0, behind: [], inFront: [], on: {}, ...more };
  const pictures = new Map(Object.values(actors).map(({ picture }) => [picture, [PICTURE]]));
  const look = zoneLook('Forest Edge');
  drawStage(canvas, viewOf(stage, pictures), { ...look, air: { ...look.air, count: 0 } }, 0);
  const pixels = new Uint32Array(canvas.bytes.buffer);
  return (x, up) => pixels[(GROUND - up) * STAGE.width + x];
}

it('shows everybody where they stand and look to, as far as the view has moved', () => {
  const at = draw({ cart: thing('cart', 100) });
  expect([at(95, 20), at(105, 20), at(80, 20)]).toEqual([LEFT_HALF, RIGHT_HALF, 0]);
  const turned = draw({ cart: thing('cart', 100, { looks: 1 }) }, { camera: 30 });
  expect([turned(65, 20), turned(75, 20)]).toEqual([RIGHT_HALF, LEFT_HALF]);
});

it('hides what is below the ground or the water, and who is in front hides who is behind', () => {
  const sunken = draw({ wolf: being('Wolf', 100, { y: -20, cut: 0 }) });
  expect(sunken(95, 15)).toBe(LEFT_HALF);
  expect(sunken(95, -5)).not.toBe(LEFT_HALF);
  const both = draw({ front: thing('cart', 110, { layer: 5 }), back: thing('cart', 100) });
  expect(both(105, 20)).toBe(LEFT_HALF);
});

it('writes on a thing, and who stands in front of it hides the words too', () => {
  const words: Partial<Stage> = { on: { sign: (canvas) => canvas.dot(95, GROUND - 20, INK) } };
  const sign = thing('board', 100);
  expect(draw({ sign }, words)(95, 20)).toBe(INK);
  expect(draw({ sign, front: thing('cart', 90, { layer: 5 }) }, words)(95, 20)).toBe(RIGHT_HALF);
});

it('carries what somebody holds along, on the side to which they look', () => {
  const held = { heldBy: { name: 'holder', x: 30, y: 10 } };
  const at = draw({ holder: being('Wolf', 100), purse: thing('purse', 0, held) });
  expect([at(65, 20), at(75, 20)]).toEqual([LEFT_HALF, RIGHT_HALF]);
  expect(at(65, 9)).not.toBe(LEFT_HALF);
});
