import { tracePixels } from '@/lib/pixels';
import { cn } from '@/lib/utils';
import * as React from 'react';

const WIDTH = 88;

const HEIGHT = 78;

const thresholds = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

const layers = '.lscy';

const inks = {
  c: 'fill-spark-coral',
  l: 'fill-spark-blue/25',
  s: 'fill-spark-blue',
  w: 'fill-white',
  y: 'fill-spark-yellow',
};

const sparks = new Map([
  ['8 9', 's'],
  ['21 5', 'y'],
  ['34 12', 'l'],
  ['52 4', 'c'],
  ['66 10', 's'],
  ['79 6', 'y'],
  ['72 18', 'c'],
  ['4 21', 'c'],
  ['84 22', 's'],
  ['15 16', 'w'],
  ['60 15', 'w'],
  ['43 7', 'w'],
]);

function smooth(from: number, to: number, value: number) {
  const part = Math.min(1, Math.max(0, (value - from) / (to - from)));

  return part * part * (3 - 2 * part);
}

function inkAt(x: number, y: number) {
  const across = x / WIDTH;

  const depth =
    y +
    3 * Math.sin(x / 9) +
    2 * Math.sin(x / 4.3 + 1) +
    20 * Math.max(0, across - 0.35) -
    4 * Math.cos(6 * across);

  const level = Math.min(3.999, smooth(12, 92, depth) * (2.7 + 1.9 * across));

  const threshold = ((thresholds[y % 8]?.[x % 8] ?? 0) + 0.5) / 64;

  return layers[Math.floor(level) + Number(level % 1 > threshold)] ?? '.';
}

const columns = [...Array(WIDTH).keys()];

const rows = [...Array(HEIGHT).keys()].map((y) =>
  columns.map((x) => sparks.get(`${x} ${y}`) ?? inkAt(x, y)).join('')
);

const paths = Object.entries(inks).map(([ink, color]) => ({
  color,
  d: tracePixels(rows, ink),
}));

function SparkPanel({
  children,
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot='spark-panel'
      className={cn(
        'relative overflow-hidden rounded-2xl bg-spark-blue-wash',
        className
      )}
      {...props}
    >
      <svg
        aria-hidden='true'
        className='absolute inset-0 size-full'
        preserveAspectRatio='xMidYMax slice'
        shapeRendering='crispEdges'
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      >
        {paths.map(({ color, d }) => (
          <path key={color} className={color} d={d} />
        ))}
      </svg>
      {children}
    </div>
  );
}

export { SparkPanel };
