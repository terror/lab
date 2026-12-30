import { markShapes } from '@/components/ui/lab-mark';
import { cn } from '@/lib/utils';
import * as React from 'react';

const ROWS = 7;

function LevelFlask({
  className,
  level,
  ...props
}: Omit<React.ComponentProps<'svg'>, 'children'> & { level: number }) {
  const empty = 100 - (Math.ceil(level * ROWS) / ROWS) * 100;

  return (
    <svg
      aria-hidden='true'
      data-slot='level-flask'
      className={cn('size-6 shrink-0', className)}
      fill='none'
      viewBox='0 0 32 32'
      {...props}
    >
      <g className='fill-muted-foreground/20'>
        <path d={markShapes.coral} />
        <path d={markShapes.blue} />
        <path d={markShapes.yellow} />
      </g>
      <g
        className='transition-[clip-path] duration-slow motion-reduce:transition-none'
        style={{ clipPath: `inset(${empty}% 0 0)` }}
      >
        <path className='fill-spark-coral' d={markShapes.coral} />
        <path className='fill-spark-blue' d={markShapes.blue} />
        <path className='fill-spark-yellow' d={markShapes.yellow} />
      </g>
    </svg>
  );
}

export { LevelFlask };
