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
