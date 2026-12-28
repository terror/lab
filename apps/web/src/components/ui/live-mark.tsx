import { markShapes } from '@/components/shared/lab-mark';
import { cn } from '@/lib/utils';
import * as React from 'react';

import { type Look, Outfit } from './outfit';

const sparkles = [
  { dx: -5, dy: -5, part: 'sparkle', size: 3, x: 5, y: 4 },
  { dx: 5, dy: -5, part: 'sparkle', size: 3, x: 24, y: 4 },
  { dx: -6, dy: 0, part: 'sparkle', size: 2, x: 2, y: 13 },
  { dx: 6, dy: 0, part: 'sparkle', size: 2, x: 28, y: 13 },
  { dx: -3, dy: -6, part: 'sparkle-proud', size: 2, x: 10, y: -3 },
  { dx: 3, dy: -6, part: 'sparkle-proud', size: 2, x: 20, y: -3 },
];

const liveMarkStates = [
  'idle',
  'assemble',
  'thinking',
  'pondering',
  'searching',
  'running',
  'painting',
  'writing',
  'done',
  'proud',
  'handoff',
  'waiting',
  'ahem',
  'gulp',
  'drift',
  'error',
  'broken',
  'recover',
  'doze',
  'wake',
  'held',
  'bubble',
  'fizz',
  'open',
  'swallow',
] as const;

type LiveMarkState = (typeof liveMarkStates)[number];

function LiveMark({
  className,
  outfit,
  pace = 1,
  state = 'idle',
  ...props
}: Omit<React.ComponentProps<'svg'>, 'children'> & {
  outfit?: Look;
  pace?: number;
  state?: LiveMarkState;
}) {
  return (
    <svg
      aria-hidden='true'
      data-slot='live-mark'
      data-state={state}
      className={cn('size-8 shrink-0 overflow-visible', className)}
      fill='none'
      viewBox='0 0 32 32'
      {...props}
    >
      <g data-part='all'>
        <rect
          className='fill-muted-foreground'
          data-part='file'
          height='8'
          width='6'
          x='19'
          y='20'
        />
        <path
          className='fill-spark-coral'
          d={markShapes.coral}
          data-part='coral'
        />
        <path
          className='fill-spark-blue'
          d={markShapes.blue}
          data-part='blue'
        />
        <path
          className='fill-spark-yellow'
          d={markShapes.yellow}
          data-part='yellow'
        />
        <rect
          className='fill-spark-coral'
          data-part='dot'
          height='16'
          rx='4.57'
          width='16'
          x='8'
          y='8'
        />
        <rect
          className='fill-spark-blue'
          data-part='bubble'
          height='4'
          width='4'
          x='14'
          y='10'
        />
        <rect
          className='fill-spark-yellow'
          data-part='bubble'
          height='4'
          width='4'
          x='14'
          y='10'
        />
        {outfit && <Outfit key={outfit.name} look={outfit} pace={pace} />}
        <rect
          className='fill-spark-blue'
          data-part='drip'
          height='4'
          width='4'
          x='26'
          y='2'
        />
        <rect
          className='fill-spark-coral'
          data-part='ping'
          height='4'
          width='4'
          x='14'
          y='-5'
        />
        <rect
          className='fill-muted-foreground'
          data-part='z'
          height='2'
          width='2'
          x='22'
          y='1'
        />
        <rect
          className='fill-muted-foreground'
          data-part='z'
          height='3'
          width='3'
          x='25'
          y='-3'
        />
        {sparkles.map(({ dx, dy, part, size, x, y }) => (
          <rect
            key={`${x}-${y}`}
            className='fill-spark-yellow'
            data-part={part}
            height={size}
            style={
              { '--dx': `${dx}px`, '--dy': `${dy}px` } as React.CSSProperties
            }
            width={size}
            x={x}
            y={y}
          />
        ))}
      </g>
    </svg>
  );
}

export { LiveMark, liveMarkStates };
