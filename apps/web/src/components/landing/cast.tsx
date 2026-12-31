import { LiveMark } from '@/components/ui/live-mark';
import { cn } from '@/lib/utils';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';

type Mood = NonNullable<ComponentProps<typeof LiveMark>['state']>;

export function Said({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'w-fit rounded-2xl border bg-card px-3.5 py-2.5 text-sm/5.5 text-balance',
        className
      )}
      {...props}
    />
  );
}

export function Cast({
  asked,
  askedStyle,
  cardClassName,
  cardStyle,
  children,
  flaskStyle,
  mood,
}: {
  asked: string;
  askedStyle: CSSProperties;
  cardClassName?: string;
  cardStyle: CSSProperties;
  children: ReactNode;
  flaskStyle: CSSProperties;
  mood: Mood;
}) {
  return (
    <div className='relative flex w-full max-w-102 flex-col'>
      <div className='flex items-end justify-between gap-4 pl-2.5'>
        <div className='relative z-1 -mb-1 flex' data-place='flask'>
          <div className='flex' style={flaskStyle}>
            <LiveMark className='size-14' state={mood} />
          </div>
        </div>
        <Said className='mb-7 max-w-45' style={askedStyle}>
          {asked}
        </Said>
      </div>
      <div
        className={cn(
          'relative rounded-card border bg-card p-5 shadow-sm',
          cardClassName
        )}
        data-place='card'
        style={cardStyle}
      >
        {children}
      </div>
    </div>
  );
}

export function CardHead({ note, title }: { note: string; title: string }) {
  return (
    <div className='mb-2 flex items-baseline justify-between gap-4'>
      <p className='text-lg/6 font-semibold tracking-tight'>{title}</p>
      <p className='text-sm text-muted-foreground tabular-nums'>{note}</p>
    </div>
  );
}
