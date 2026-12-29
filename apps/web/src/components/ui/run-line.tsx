import { CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import { ChevronRightIcon } from 'lucide-react';
import * as React from 'react';

function Separator({ className }: { className?: string }) {
  return (
    <span
      data-slot='run-line-separator'
      aria-hidden='true'
      className={cn('shrink-0 text-muted-foreground/70', className)}
    >
      ·
    </span>
  );
}

function RunLine({
  children,
  className,
  fit = false,
  mark,
  stall = 0,
  style,
  ...props
}: React.ComponentProps<'div'> & {
  fit?: boolean;
  mark?: React.ReactNode;
  stall?: number;
}) {
  return (
    <div
      data-slot='run-line'
      data-stalled={stall > 0 || undefined}
      className={cn(
        'flex min-w-0 items-center gap-2 text-sm text-muted-foreground',
        className
      )}
      style={{ '--stall': stall, ...style } as React.CSSProperties}
      {...props}
    >
      {mark && (
        <span
          data-slot='run-line-mark'
          aria-hidden='true'
          className='flex size-4 shrink-0 items-center justify-center'
        >
          {mark}
        </span>
      )}
      <div
        data-slot='run-line-row'
        className={cn(
          'relative flex h-6.5 min-w-0 items-center gap-x-1 overflow-hidden whitespace-nowrap',
          !fit && '@container flex-1'
        )}
      >
        {children}
      </div>
    </div>
  );
}

function RunLineVerb({
  className,
  live = false,
  tick = false,
  ...props
}: React.ComponentProps<'span'> & { live?: boolean; tick?: boolean }) {
  return (
    <span
      data-slot='run-line-verb'
      data-live={live || undefined}
      data-tick={tick || undefined}
      className={cn(
        'min-w-12 truncate data-live:shimmer data-live:shimmer-color-foreground motion-reduce:shimmer-none',
        className
      )}
      {...props}
    />
  );
}

function RunLineTime({
  className,
  roomy = false,
  ...props
}: React.ComponentProps<'span'> & { roomy?: boolean }) {
  return (
    <>
      <Separator className={cn(roomy && 'max-sm:hidden')} />
      <span
        data-slot='run-line-time'
        role='timer'
        className={cn(
          'shrink-0 tabular-nums',
          roomy && 'max-sm:hidden',
          className
        )}
        {...props}
      />
    </>
  );
}

function RunLineNote({
  className,
  roomy = false,
  ...props
}: React.ComponentProps<'span'> & { roomy?: boolean }) {
  return (
    <>
      <Separator className={cn(roomy && 'max-sm:hidden')} />
      <span
        data-slot='run-line-note'
        className={cn('min-w-0 truncate', roomy && 'max-sm:hidden', className)}
        {...props}
      />
    </>
  );
}

function RunLineSummary({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <>
      <Separator className='hidden @md:inline' />
      <span
        data-slot='run-line-summary'
        className={cn(
          'hidden min-w-0 shrink-10000 truncate @md:inline',
          className
        )}
        {...props}
      />
    </>
  );
}

function RunLineToggle({
  children,
  className,
  ...props
}: Omit<React.ComponentProps<typeof CollapsibleTrigger>, 'asChild'>) {
  return (
    <CollapsibleTrigger
      data-slot='run-line-toggle'
      className={cn(
        'min-w-12 shrink-100 cursor-pointer text-left transition-colors after:absolute after:inset-0 hover:text-foreground',
        className
      )}
      {...props}
    >
      <span className='block truncate'>{children}</span>
    </CollapsibleTrigger>
  );
}

function RunLineChevron({ open }: { open: boolean }) {
  return (
    <ChevronRightIcon
      data-slot='run-line-chevron'
      aria-hidden='true'
      className={cn(
        'size-4 shrink-0 transition-transform',
        open && 'rotate-90'
      )}
    />
  );
}

function RunTab({ className, ...props }: React.ComponentProps<'button'>) {
  return (
    <button
      data-slot='run-tab'
      className={cn(
        'flex h-8 max-w-full min-w-0 cursor-pointer items-center rounded-t-card border border-b-0 bg-background px-3 text-left transition-colors hover:bg-muted',
        className
      )}
      type='button'
      {...props}
    />
  );
}

export {
  RunLine,
  RunLineChevron,
  RunLineNote,
  RunLineSummary,
  RunLineTime,
  RunLineToggle,
  RunLineVerb,
  RunTab,
};
