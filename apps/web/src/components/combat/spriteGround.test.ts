import { describe, expect, it } from 'vitest';
import { findGround } from './spriteGround';

/** A picture in letters: # is solid, + is a faint edge. */
function pixels(rows: string[]): Uint8ClampedArray {
  const opacity: Record<string, number> = { '#': 255, '+': 90 };
  return new Uint8ClampedArray([...rows.join('')].flatMap((pixel) => [0, 0, 0, opacity[pixel] ?? 0]));
}

describe('findGround', () => {
  it('finds the edges of the figure, without its faint edge', () => {
    const rows = [
      '..........',
      '...####...',
      '..+####...',
      '...#..#...',
      '...++++...',
    ];
    expect(findGround(pixels(rows), 10, 5)).toEqual({ left: 0.3, right: 0.3, bottom: 0.2 });
  });

  it('finds nothing in an empty picture', () => {
    expect(findGround(pixels(['...', '.+.']), 3, 2)).toBeNull();
  });
});
