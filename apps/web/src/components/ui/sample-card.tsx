import { tracePixels } from '@/lib/pixels';
import { cn } from '@/lib/utils';
import * as React from 'react';

import { type PictureName, pictureFrames } from './sample-pictures';

const inks = {
  c: 'fill-spark-coral',
  k: 'fill-outfit-dark',
  m: 'fill-muted-foreground',
  o: 'fill-muted-foreground/55',
  p: 'fill-background',
  s: 'fill-spark-blue',
  w: 'fill-outfit-trim',
  y: 'fill-spark-yellow',
};

function PictureFrame({
  className,
  rows,
}: {
  className?: string;
  rows: string[];
}) {
  return (
    <g className={className}>
      {Object.entries(inks).map(([ink, color]) => (
        <path key={ink} className={color} d={tracePixels(rows, ink)} />
      ))}
    </g>
  );
}

function SampleCard({
  caption,
  className,
  picture,
  title,
  ...props
}: Omit<React.ComponentProps<'button'>, 'children' | 'title'> & {
  caption: string;
  picture: PictureName;
  title: string;
}) {
  const { lively, rest } = pictureFrames(picture);

  return (
    <button
      data-slot='sample-card'
      className={cn(
        'group/sample flex w-full items-center gap-3.5 rounded-card bg-foreground/4 p-3 text-left text-sm transition-colors hover:bg-foreground/8 focus-visible:bg-foreground/8 @2xl:flex-col @2xl:items-start @2xl:gap-2.5',
        className
      )}
      type='button'
      {...props}
    >
      <svg
        aria-hidden='true'
        className='h-10 w-14 shrink-0 @2xl:h-15 @2xl:w-21'
        shapeRendering='crispEdges'
        viewBox='0 0 28 20'
      >
        <PictureFrame
          className='group-hover/sample:invisible group-focus-visible/sample:invisible'
          rows={rest}
        />
        <PictureFrame
          className='invisible group-hover/sample:visible group-focus-visible/sample:visible'
          rows={lively}
        />
      </svg>
      <span className='flex min-w-0 flex-col'>
        <span className='font-medium'>{title}</span>
        <span className='text-xs text-muted-foreground'>{caption}</span>
      </span>
    </button>
  );
}

export { PictureFrame, SampleCard };
