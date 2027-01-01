import type { Ink } from './ink';
import type { Easel, Pen } from './pixel-art';

const ROOM = { height: 44, width: 56 };

const TOP = 8;

export const STREET = 168;

type Point = readonly [x: number, y: number];

export function along(path: readonly Point[], progress: number): Point {
  const legs = path.slice(1).map((to, index) => {
    const from = path[index] ?? to;

    return {
      from,
      length: Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]),
      to,
    };
  });

  let left =
    Math.min(1, Math.max(0, progress)) *
    legs.reduce((total, { length }) => total + length, 0);

  for (const { from, length, to } of legs) {
    if (left <= length) {
      const share = length === 0 ? 1 : left / length;

      return [
        from[0] + (to[0] - from[0]) * share,
        from[1] + (to[1] - from[1]) * share,
      ];
    }

    left -= length;
  }

  return path.at(-1) ?? [0, 0];
}

export function dotted(pen: Pen, from: Point, to: Point, color: string) {
  const length = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]);

  for (let step = 0; step <= length; step += 3) {
    const [x, y] = along([from, to], step / length);

    pen(x, y, 1, 1, color);
  }
}

export function drawRooms(
  { at, ink, pen }: Easel,
  rooms: readonly { lit: boolean; paint: (pen: Pen) => void }[]
) {
  const end = rooms.length * (ROOM.width + 1);

  pen(0, TOP - 1, end + 1, ROOM.height + 2, ink.wall);
  pen(0, 4, end + 3, 1, ink.edge);
  pen(0, 5, end + 3, 2, ink.snow);

  for (const [index, { lit }] of rooms.entries()) {
    const x = index * (ROOM.width + 1);

    pen(x, TOP, ROOM.width, ROOM.height, lit ? ink.lit : ink.room);
    pen(x, TOP + ROOM.height - 2, ROOM.width, 2, ink.floor);
  }

  for (let x = 0; x < STREET; x += 1) {
    const drift = Math.round(
      Math.sin(x * 0.09) * 1.1 + Math.sin(x * 0.031 + 2) * 1.2
    );

    const y = TOP + ROOM.height + 1 + (x <= end ? 0 : drift);

    pen(x, y, 1, 20, ink.snow);

    if (x > end) {
      pen(x, y, 1, 1, ink.edge);
    }
  }

  for (const [index, { paint }] of rooms.entries()) {
    paint(at(index * (ROOM.width + 1), TOP));
  }
}

export function drawCloud(pen: Pen, ink: Ink, x: number, y: number) {
  const puffs = [
    [8, 14],
    [5, 20],
    [3, 26],
    [1, 31],
    [0, 34],
    [0, 34],
    [0, 34],
  ] as const;

  for (const [line, [inset, width]] of puffs.entries()) {
    pen(x + inset - 1, y + line * 2, width + 2, 4, ink.edge);
  }

  for (const [line, [inset, width]] of puffs.entries()) {
    pen(x + inset, y + 1 + line * 2, width, 2, ink.snow);
  }
}
