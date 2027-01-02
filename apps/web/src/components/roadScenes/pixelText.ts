import { ramp } from '../combat/animations/pixelCanvas';
import type { PixelCanvas, Point } from '../combat/animations/pixelCanvas';
import { COLOURS } from '../combat/animations/sprites.constants';

const WIDTH = 3;
const HEIGHT = 5;
/** From one line to the next. */
const LINE = HEIGHT + 2;

/** Five rows from top to bottom, each a number from 0 to 7 whose three bits are its pixels. */
const LETTERS: Readonly<Record<string, string>> = {
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227',
  J: '11152', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644', Q: '25531', R: '65655',
  S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247',
  0: '75557', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34757', 7: '71222', 8: '75757', 9: '75716',
  '+': '02720', '-': '00700', '.': '00002', ',': '00024', '!': '22202', '?': '61202', "'": '22000', ':': '02020',
  '#': '57575', '*': '05250', '♪': '32266', '♥': '57720',
};

export const INK = ramp('1a1018')[0];
const PAPER = ramp('fff6dc')[0];

export function textWidth(text: string, scale = 1): number {
  return (text.length * (WIDTH + 1) - 1) * scale;
}

/** Writes one line in capital letters, with its upper left corner at a place. */
export function write(canvas: PixelCanvas, text: string, { x, y }: Point, paint: number, scale = 1): void {
  [...text].forEach((letter, index) => {
    const rows = LETTERS[letter];
    if (!rows) return;
    for (let row = 0; row < HEIGHT * scale; row++) {
      for (let column = 0; column < WIDTH * scale; column++) {
        const bits = Number(rows[Math.floor(row / scale)]);
        if (bits & (4 >> Math.floor(column / scale))) {
          canvas.dot(x + index * (WIDTH + 1) * scale + column, y + row, paint);
        }
      }
    }
  });
}

/** The same with a dark rim, readable on everything. */
export function writeBold(canvas: PixelCanvas, text: string, at: Point, paint: number, scale = 2): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx || dy) write(canvas, text, { x: at.x + dx, y: at.y + dy }, INK, scale);
    }
  }
  write(canvas, text, at, paint, scale);
}

/** Lines one below the other. `x` is the middle, and `y` the top of the first one. */
export function writeLines(canvas: PixelCanvas, lines: readonly string[], { x, y }: Point): void {
  lines.forEach((line, index) => {
    write(canvas, line, { x: x - textWidth(line) / 2, y: y + index * LINE }, INK);
  });
}

/** The same on a wooden board of its own. */
export function writeOnBoard(canvas: PixelCanvas, lines: readonly string[], { x, y }: Point): void {
  const width = widest(lines) + 6;
  drawBoard(canvas, { left: Math.round(x - width / 2), top: Math.round(y) - 3, width, height: lines.length * LINE + 4 }, COLOURS.wood[1]);
  writeLines(canvas, lines, { x, y });
}

function widest(lines: readonly string[]): number {
  return Math.max(...lines.map((line) => textWidth(line)));
}

interface Box { left: number; top: number; width: number; height: number }

/** With a dark rim and without corners. */
function drawBoard(canvas: PixelCanvas, { left, top, width, height }: Box, paint: number): void {
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const isSide = column === 0 || column === width - 1;
      const isEdge = row === 0 || row === height - 1;
      if (!(isSide && isEdge)) canvas.dot(left + column, top + row, isSide || isEdge ? INK : paint);
    }
  }
}

/** A speech bubble above a head, or beside it if there is no room above. Lines are separated by "/". */
export function speechBubble(canvas: PixelCanvas, text: string, { x, y }: Point): void {
  const lines = text.split('/');
  const width = widest(lines) + 8;
  const height = lines.length * LINE + 5;
  const isAbove = y - height - 4 >= 0;
  const left = Math.round(Math.max(1, Math.min(canvas.width - width - 1, isAbove ? x - width / 2 : x - width - 8)));
  const top = Math.round(Math.max(1, y - height - 4));
  drawBoard(canvas, { left, top, width, height }, PAPER);
  const tail = Math.max(left + 4, Math.min(left + width - 5, Math.round(x)));
  for (let row = 0; row < 4; row++) {
    for (let column = -3 + row; column <= 3 - row; column++) {
      canvas.dot(tail + column, top + height - 1 + row, Math.abs(column) === 3 - row ? INK : PAPER);
    }
  }
  writeLines(canvas, lines, { x: left + width / 2, y: top + 4 });
}
