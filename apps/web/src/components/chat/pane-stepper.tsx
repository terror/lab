import { IconButton } from '@/components/ui/icon-button';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function PaneStepper({
  count,
  index,
  name,
  onStep,
}: {
  count: number;
  index: number;
  name: string;
  onStep: (index: number) => void;
}) {
  if (count < 2 || index < 0) {
    return null;
  }

  return (
    <span className='ml-auto flex items-center pointer-coarse:gap-5'>
      <span className='mr-1 tabular-nums'>
        {index + 1} of {count}
      </span>
      <IconButton
        label={`Previous ${name}`}
        onClick={() => onStep((index - 1 + count) % count)}
        size='icon-xs'
      >
        <ChevronLeft aria-hidden='true' />
      </IconButton>
      <IconButton
        label={`Next ${name}`}
        onClick={() => onStep((index + 1) % count)}
        size='icon-xs'
      >
        <ChevronRight aria-hidden='true' />
      </IconButton>
    </span>
  );
}
