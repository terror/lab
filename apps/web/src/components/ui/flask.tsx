import { markShapes } from '@/components/shared/lab-mark';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import * as React from 'react';

const parts = [
  { color: 'fill-spark-coral', name: 'instructions', shape: markShapes.coral },
  { color: 'fill-spark-blue', name: 'files', shape: markShapes.blue },
  { color: 'fill-spark-yellow', name: 'memories', shape: markShapes.yellow },
] as const;

type FlaskPart = (typeof parts)[number]['name'];

type Contents = Record<FlaskPart, boolean>;

function Flask({
  className,
  contents,
  lit,
  ...props
}: Omit<React.ComponentProps<'svg'>, 'children'> & {
  contents: Contents;
  lit?: FlaskPart;
}) {
  const still = !useMoment('places.fill').on;

  return (
    <svg
      aria-hidden='true'
      data-slot='flask'
      className={cn('size-4 shrink-0', className)}
      fill='none'
      viewBox='0 0 32 32'
      {...props}
    >
      {parts.map(({ color, name, shape }) => (
        <g
          key={name}
          data-dim={(lit !== undefined && lit !== name) || undefined}
          data-full={contents[name]}
          data-part={name}
          className='transition-opacity duration-base data-dim:opacity-30 motion-reduce:transition-none'
        >
          <path className='fill-muted-foreground/30' d={shape} />
          <path
            data-still={still || undefined}
            className={cn(
              'transition-transform duration-story ease-out data-still:transition-none motion-reduce:transition-none',
              color
            )}
            d={shape}
            style={{
              transform: `scaleY(${contents[name] ? 1 : 0})`,
              transformBox: 'fill-box',
              transformOrigin: 'bottom',
            }}
          />
        </g>
      ))}
    </svg>
  );
}

export { Flask, type FlaskPart };
