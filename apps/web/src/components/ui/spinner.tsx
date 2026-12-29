import { cn } from '@/lib/utils';
import * as React from 'react';

const STEP_MS = 100;

const cells = [
  { x: 6, y: 0 },
  { x: 10, y: 2 },
  { x: 12, y: 6 },
  { x: 10, y: 10 },
  { x: 6, y: 12 },
  { x: 2, y: 10 },
  { x: 0, y: 6 },
  { x: 2, y: 2 },
];

function Spinner({
  className,
  ...props
}: Omit<React.ComponentProps<'svg'>, 'children'>) {
  return (
    <svg
      aria-hidden='true'
      data-slot='spinner'
      className={cn('size-3.75 shrink-0', className)}
      fill='currentColor'
      shapeRendering='crispEdges'
      viewBox='0 0 15 15'
      {...props}
    >
      {cells.map(({ x, y }, index) => (
        <rect
          key={`${x}-${y}`}
          height='3'
          opacity={(index + 1) / cells.length}
          style={{ animationDelay: `${(index - cells.length) * STEP_MS}ms` }}
          width='3'
          x={x}
          y={y}
        />
      ))}
    </svg>
  );
}

export { Spinner };
