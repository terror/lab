import { markOutline } from '@/components/shared/lab-mark';
import { interior, surface } from '@/components/ui/meter';
import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';
import * as React from 'react';

const PAGE_HEIGHT = 5;

const UNKNOWN = 0.35;

function ReadingFlask({
  className,
  label,
  pour,
  value,
  valueText,
}: {
  className?: string;
  label: string;
  pour?: number;
  value?: number;
  valueText?: string;
}) {
  const id = React.useId();
  const still = !useMoment('file.read').on;

  const level = Math.min(surface(value ?? UNKNOWN), 27);
  const landing = pour === undefined ? level : surface(UNKNOWN);

  return (
    <div
      aria-label={label}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={value === undefined ? undefined : Math.round(value * 100)}
      aria-valuetext={valueText}
      className={cn('size-10 shrink-0', className)}
      data-slot='reading-flask'
      data-still={still || undefined}
      role='progressbar'
      style={
        { '--surface': `${landing - PAGE_HEIGHT}px` } as React.CSSProperties
      }
    >
      <svg
        aria-hidden='true'
        className='size-full overflow-visible'
        fill='none'
        shapeRendering='crispEdges'
        viewBox='0 0 32 32'
      >
        <defs>
          <clipPath id={id}>
            <path d={interior} />
          </clipPath>
        </defs>
        {['first', 'second'].map((page) => (
          <rect
            key={page}
            className='fill-muted-foreground forced-colors:fill-[CanvasText]'
            data-part='page'
            height={PAGE_HEIGHT}
            width='4'
            x='14'
          />
        ))}
        <g clipPath={`url(#${id})`}>
          <g
            className='transition-transform duration-base ease-out motion-reduce:transition-none'
            data-part='level'
            style={{
              transform: `translateY(${level}px)`,
              ...(pour !== undefined && {
                transitionDuration: `${pour}ms`,
                transitionTimingFunction: 'linear',
              }),
            }}
          >
            <rect
              className='fill-spark-blue forced-colors:fill-[CanvasText]'
              data-part='liquid'
              height='34'
              width='32'
            />
          </g>
        </g>
        <path
          className='stroke-muted-foreground forced-colors:stroke-[CanvasText]'
          d={markOutline}
          strokeWidth='2'
        />
      </svg>
    </div>
  );
}

export { ReadingFlask };
