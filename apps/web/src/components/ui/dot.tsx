import { cn } from '@/lib/utils';
import * as React from 'react';

const tones = {
  attention: 'bg-status-attention',
  away: 'bg-presence-away',
  done: 'bg-status-done',
  failed: 'bg-destructive',
  live: 'bg-status-live',
  off: 'border border-muted-foreground',
  on: 'bg-status-live',
  online: 'bg-presence-online',
};

function Dot({
  className,
  tone,
  ...props
}: React.ComponentProps<'span'> & { tone: keyof typeof tones }) {
  return (
    <span
      aria-hidden='true'
      data-slot='dot'
      data-tone={tone}
      className={cn(
        'inline-block size-[7px] shrink-0 rounded-[2px]',
        tones[tone],
        className
      )}
      {...props}
    />
  );
}

export { Dot };
