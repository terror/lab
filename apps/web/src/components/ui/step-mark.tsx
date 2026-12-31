import { useMoment } from '@/lib/feel/moment';
import { cn } from '@/lib/utils';

import { markOutline, markShapes } from './lab-mark';

export type MarkShape = keyof typeof markShapes;

const colors: Record<MarkShape, string> = {
  blue: 'fill-spark-blue',
  coral: 'fill-spark-coral',
  yellow: 'fill-spark-yellow',
};

const shapes = Object.keys(markShapes) as MarkShape[];

export function StepMark({
  filled,
  label,
}: {
  filled: readonly MarkShape[];
  label: string;
}) {
  const { on } = useMoment('welcome.pour');

  return (
    <svg
      aria-label={label}
      className='size-8 shrink-0'
      fill='none'
      role='img'
      viewBox='0 0 32 32'
    >
      <path className='fill-foreground/14' d={markOutline} />
      {shapes.map((shape) => (
        <path
          key={shape}
          className={cn(
            'origin-bottom transform-fill',
            colors[shape],
            on && 'transition-transform duration-story ease-out',
            !filled.includes(shape) && 'scale-y-0'
          )}
          d={markShapes[shape]}
        />
      ))}
    </svg>
  );
}
