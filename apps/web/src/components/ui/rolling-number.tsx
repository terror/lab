import { useMoment } from '@/lib/feel/moment';
import { roll } from '@/lib/feel/motion';
import { cn } from '@/lib/utils';
import NumberFlow, { type Format } from '@number-flow/react';

function RollingNumber({
  className,
  format,
  value,
}: {
  className?: string;
  format?: Format;
  value: number;
}) {
  const rolls = useMoment('places.roll').on;

  return (
    <>
      <span className='sr-only'>
        {new Intl.NumberFormat('en-US', format).format(value)}
      </span>
      <NumberFlow
        animated={rolls}
        aria-hidden='true'
        className={cn('-my-[0.25em] tabular-nums', className)}
        data-slot='rolling-number'
        format={format}
        locales='en-US'
        opacityTiming={roll.fade}
        spinTiming={roll.turn}
        transformTiming={roll.turn}
        value={value}
      />
    </>
  );
}

export { RollingNumber };
