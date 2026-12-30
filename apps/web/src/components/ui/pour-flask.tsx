import { markShapes } from '@/components/ui/lab-mark';
import { cn } from '@/lib/utils';
import * as React from 'react';

type PourPhase = 'brew' | 'gulp' | 'idle' | 'pour';

const bubbles = [
  { color: 'fill-spark-blue', x: 12, y: 18 },
  { color: 'fill-spark-yellow', x: 16, y: 18 },
  { color: 'fill-spark-blue', x: 14, y: 20 },
];

const drops = [
  'bg-spark-blue',
  'bg-spark-yellow',
  'bg-spark-blue',
  'bg-spark-yellow',
];

function Layer({
  children,
  part,
}: {
  children: React.ReactNode;
  part: string;
}) {
  return (
    <svg
      className='absolute inset-0 size-full overflow-visible'
      data-part={part}
      shapeRendering='crispEdges'
      viewBox='0 0 32 32'
    >
      {children}
    </svg>
  );
}

function PourFlask({
  className,
  phase,
}: {
  className?: string;
  phase: PourPhase;
}) {
  return (
    <span
      aria-hidden='true'
      data-phase={phase}
      data-slot='pour-flask'
      className={cn('relative block size-24 shrink-0', className)}
    >
      <span className='absolute inset-0' data-part='flask'>
        <Layer part='glass'>
          <path className='fill-spark-blue/30' d={markShapes.blue} />
          <path className='fill-spark-yellow/40' d={markShapes.yellow} />
        </Layer>
        <Layer part='liquid'>
          <path className='fill-spark-blue' d={markShapes.blue} />
          <path className='fill-spark-yellow' d={markShapes.yellow} />
        </Layer>
        <Layer part='neck'>
          <path className='fill-spark-coral' d={markShapes.coral} />
        </Layer>
        <Layer part='bubbles'>
          {bubbles.map(({ color, x, y }) => (
            <rect
              key={`${x} ${y}`}
              className={color}
              height='4'
              width='4'
              x={x}
              y={y}
            />
          ))}
        </Layer>
      </span>
      {drops.map((color, index) => (
        <span
          key={index}
          className={cn('absolute top-0 left-0 z-1 size-3', color)}
          data-part='drop'
          style={{ '--order': index } as React.CSSProperties}
        />
      ))}
    </span>
  );
}

export { PourFlask, type PourPhase };
