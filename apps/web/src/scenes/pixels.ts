import type { Stage } from './scene';

export const CELL = 4;

const CORNER = 22;

export type Box = NonNullable<Stage['box']>;

export function snap(value: number) {
  return Math.floor(value / CELL) * CELL;
}

export function topEdge({ left, width }: Box) {
  return {
    count: Math.max(0, Math.floor((width - 2 * CORNER) / CELL)),
    left: Math.round(left) + CORNER,
  };
}

export function rangeOf(random: () => number) {
  return (from: number, to: number) => from + random() * (to - from);
}

export function fade(context: CanvasRenderingContext2D, left: number) {
  context.globalAlpha = Math.min(1, Math.max(0, Math.ceil(4 * left) / 4));
}

export function stamp(
  context: CanvasRenderingContext2D,
  art: readonly string[],
  x: number,
  y: number
) {
  for (const [row, line] of art.entries()) {
    for (let column = 0; column < line.length; column++) {
      if (line[column] === '#') {
        context.fillRect(x + column * CELL, y + row * CELL, CELL, CELL);
      }
    }
  }
}
