import { random } from '@/lib/feel/seed';
import { tracePixels } from '@/lib/pixels';
import { cn } from '@/lib/utils';

import { LiveMark } from './live-mark';

const comet = [
  '..............yyy',
  '..........yyyyyy.',
  '.......yyyyyyy...',
  '.wwyyyyyyyyy.....',
  'wwwwyyyyy........',
  'wwwwyyy..........',
  '.ww..............',
];

const MOON = 'M150 7h6v1h2v2h1v6h-1v2h-2v1h-6v-1h-2v-2h-1v-6h1v-2h2z';

const WINDOWS = 'M97 42h2v3h-2zM101 42h2v3h-2zM27 40h2v3h-2zM139 41h2v3h-2z';

const ROOFS =
  'M0 41h14v7h-14zM14 36h22v12h-22zM36 40h16v8h-16zM52 38h34v10h-34zM86 40h24v8h-24zM110 35h16v13h-16zM126 39h22v9h-22zM148 34h14v14h-14zM162 40h18v8h-18z';

const next = random('night-sky');

const STARS = Array.from(
  { length: 54 },
  () => `M${Math.floor(next() * 192)} ${2 + Math.floor(next() * 30)}h1v1h-1z`
).join('');

function NightSky({
  className,
  comet: passing,
  night,
}: {
  className?: string;
  comet: boolean;
  night: number;
}) {
  return (
    <div
      aria-hidden='true'
      data-comet={passing || undefined}
      data-slot='night-sky'
      className={cn('relative h-48 overflow-hidden', className)}
    >
      <svg
        className='absolute top-0 left-1/2 h-48 w-180 -translate-x-1/2 overflow-visible'
        shapeRendering='crispEdges'
        viewBox='0 0 180 48'
      >
        <path
          d={STARS}
          data-part='stars'
          style={{ transform: `translateX(${night * -2}px)` }}
        />
        <path d={MOON} data-part='moon' />
        <path d={ROOFS} data-part='roofs' />
        <path className='fill-spark-yellow' d={WINDOWS} />
      </svg>
      <svg
        className='absolute top-8 left-1/2 ml-9 h-7 w-17'
        data-part='comet'
        shapeRendering='crispEdges'
        viewBox='0 0 17 7'
      >
        <path className='fill-spark-yellow' d={tracePixels(comet, 'y')} />
        <path className='fill-white' d={tracePixels(comet, 'w')} />
      </svg>
      <LiveMark
        className='absolute bottom-9 left-1/2 -ml-28 size-16'
        state={passing ? 'waiting' : 'doze'}
      />
    </div>
  );
}

export { NightSky };
