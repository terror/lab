import { useLayoutEffect, useRef } from 'react';

export const CELL = 8;

export type Grid = { columns: number; rows: number };

export type Stops = readonly [
  readonly [at: number, color: number],
  ...(readonly [at: number, color: number])[],
];

const thresholds = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (step) => (step + 0.5) / 16
);

function threshold(x: number, y: number) {
  return thresholds[(y % 4) * 4 + (x % 4)] ?? 0;
}

function channels(color: number) {
  return [color >> 16, (color >> 8) & 255, color & 255] as const;
}

export function mix(from: number, to: number, progress: number) {
  const [red, green, blue] = channels(from);
  const [nextRed, nextGreen, nextBlue] = channels(to);

  return (
    (Math.round(red + (nextRed - red) * progress) << 16) |
    (Math.round(green + (nextGreen - green) * progress) << 8) |
    Math.round(blue + (nextBlue - blue) * progress)
  );
}

export function dithered(stops: Stops, along: number, edge: number) {
  let [from, color] = stops[0];

  for (const [to, next] of stops) {
    if (along <= to) {
      return along - from > edge * (to - from) ? next : color;
    }

    [from, color] = [to, next];
  }

  return color;
}

export type Paint = (x: number, y: number, edge: number) => number;

function Pixels({
  draw,
  grid: { columns, rows },
}: {
  draw: (context: CanvasRenderingContext2D) => void;
  grid: Grid;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d');

    if (context && columns > 0 && rows > 0) {
      draw(context);
    }
  }, [columns, draw, rows]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className='pointer-events-none top-0 left-0 max-w-none'
      height={rows}
      style={{
        height: rows * CELL,
        imageRendering: 'pixelated',
        position: 'absolute',
        width: columns * CELL,
      }}
      width={columns}
    />
  );
}

export function Sky({ grid, paint }: { grid: Grid; paint: Paint }) {
  const { columns, rows } = grid;

  return (
    <Pixels
      draw={(context) => {
        const image = context.createImageData(columns, rows);

        for (let y = 0; y < rows; y += 1) {
          for (let x = 0; x < columns; x += 1) {
            const color = paint(x, y, threshold(x, y));
            const cell = (y * columns + x) * 4;

            image.data[cell] = color >> 16;
            image.data[cell + 1] = (color >> 8) & 255;
            image.data[cell + 2] = color & 255;
            image.data[cell + 3] = 255;
          }
        }

        context.putImageData(image, 0, 0);
      }}
      grid={grid}
    />
  );
}

export type Speck = { color: number; x: number; y: number };

export function Specks({
  grid,
  specks,
}: {
  grid: Grid;
  specks: readonly Speck[];
}) {
  return (
    <Pixels
      draw={(context) => {
        context.clearRect(0, 0, grid.columns, grid.rows);

        for (const { color, x, y } of specks) {
          context.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
          context.fillRect(Math.round(x), Math.round(y), 1, 1);
        }
      }}
      grid={grid}
    />
  );
}
