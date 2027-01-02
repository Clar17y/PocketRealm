import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { lookOf } from './animations/looks';
import { timeBeat } from './beatTiming';
import { stageAlly } from './fightStageUtils';
import type { StagePop } from './fightStageUtils';
import { StageFigure } from './StageFigure';

const ID = stageAlly('ysolde');
const NUMBERS = ['-1', '-2', '-3', '-4'];

/** How far right and down from the middle of a figure everything starts that rises over it. */
function placesAt(edge?: 'left' | 'right'): [number, number][] {
  const pops = [
    ...NUMBERS.map((text): StagePop => ({ target: ID, text, tone: 'damage' })),
    { target: ID, text: 'Dodged', tone: 'note' } as const,
  ];
  const beat = timeBeat({
    key: 1,
    moves: [{ by: 'spider', actionId: 'bite', label: 'Bite', targets: [{ id: ID, outcome: 'hit' }], pops, isAnswer: true }],
    guarding: [],
  }, (move) => lookOf(move, { name: 'Spider' }));
  const { container } = render(
    <StageFigure id={ID} beats={[beat]} pace={1} isDuel={false} isFallen={false} edge={edge} className="" />,
  );
  // Such as "calc(50% - 46px)"
  const offsetOf = (place: string) => Number(/[+-] [\d.]+(?=px)/.exec(place)?.[0].replace(' ', ''));
  return [...container.querySelectorAll<HTMLElement>('.stage-pop')]
    .map(({ style }) => [offsetOf(style.left), offsetOf(style.top)]);
}

describe('StageFigure', () => {
  afterEach(cleanup);

  it('keeps numbers on the stage for a figure at its edge, and a word below all of them', () => {
    const left = placesAt('left');
    const numbers = left.slice(0, NUMBERS.length);

    expect(new Set(numbers.map(String)).size).toBe(NUMBERS.length);
    expect(Math.min(...numbers.map(([right]) => right))).toBe(0);
    expect(left.at(-1)?.[0]).toBe(0);
    expect(left.at(-1)?.[1]).toBeGreaterThan(Math.max(...numbers.map(([, down]) => down)));

    expect(placesAt('right').map(([right, down]) => [Math.abs(right), down])).toEqual(left);
    expect(Math.max(...placesAt('right').map(([right]) => right))).toBe(0);
    // Everywhere else there is room on both sides.
    expect(Math.min(...placesAt().map(([right]) => right))).toBeLessThan(0);
  });
});
