import type { Stage } from '../scene';
import { CELL } from './bank';

const CORNER = 22;
const DEEPEST = 3;
const DUSTING = 0.7;
const REACH = 3;
const TAPER = 3;

export type Box = NonNullable<Stage['box']>;

export function ledgeLeft(box: Box) {
  return Math.round(box.left) + CORNER;
}

function limit(ledge: number[], column: number) {
  const inset = Math.min(column, ledge.length - 1 - column);

  return Math.min(DEEPEST, 1 + Math.floor(inset / TAPER));
}

function exposure(ledge: number[], column: number) {
  const height = ledge[column] ?? 0;

  return (
    3 * height - (ledge[column - 1] ?? height) - (ledge[column + 1] ?? height)
  );
}

export function settle(ledge: number[], column: number) {
  const [spot] = Array.from(
    { length: 2 * REACH + 1 },
    (_, index) => column - REACH + index
  )
    .filter((near) => (ledge[near] ?? Infinity) < limit(ledge, near))
    .toSorted((a, b) => exposure(ledge, a) - exposure(ledge, b));

  if (spot !== undefined) {
    ledge[spot] = (ledge[spot] ?? 0) + 1;
  }
}

export function fitLedge(ledge: number[], box: Box, random: () => number) {
  const count = Math.max(0, Math.floor((box.width - 2 * CORNER) / CELL));

  if (count === ledge.length) {
    return;
  }

  const kept = Math.min(ledge.length, count);
  const added = count - kept;

  ledge.push(...Array.from({ length: added }, () => 0));
  ledge.length = count;

  for (const [column, height] of ledge.entries()) {
    ledge[column] = Math.min(height, limit(ledge, column));
  }

  for (let flake = 0; flake < added * DUSTING; flake++) {
    settle(ledge, kept + Math.floor(random() * added));
  }
}
