import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dot } from '@/components/ui/dot';
import { ProgressCount } from '@/components/ui/progress-count';
import { cn } from '@/lib/utils';
import type { PlanStep } from '@lab/protocol/plan';
import { type ReactNode, type Ref, useId } from 'react';

export function PlanCard({
  children,
  count,
  steps,
}: {
  children: ReactNode;
  count?: Ref<HTMLSpanElement>;
  steps: readonly PlanStep[];
}) {
  const heading = useId();

  return (
    <section aria-labelledby={heading}>
      <Card className='gap-1 py-3.5' variant='inset'>
        <div className='flex items-baseline justify-between gap-3'>
          <h3 className='text-sm font-medium' id={heading}>
            Plan
          </h3>
          <ProgressCount
            done={steps.filter(({ status }) => status === 'done').length}
            ref={count}
            total={steps.length}
          />
        </div>
        {children}
      </Card>
    </section>
  );
}

export function PlanMark({
  id,
  onToggle,
  status,
}: Pick<PlanStep, 'status'> & { id: string; onToggle?: () => void }) {
  return (
    <span className='relative flex'>
      <Checkbox
        checked={status === 'done'}
        className='disabled:cursor-default disabled:opacity-100'
        disabled={!onToggle}
        id={id}
        onCheckedChange={onToggle}
      />
      {status === 'active' && (
        <Dot
          className='pointer-events-none absolute inset-0 m-auto size-1.25'
          tone='live'
        />
      )}
    </span>
  );
}

export function PlanText({ id, status, text }: PlanStep & { id: string }) {
  const done = status === 'done';

  return (
    <label
      className={cn(
        'min-w-0 flex-1 wrap-break-word',
        done && 'text-muted-foreground'
      )}
      htmlFor={id}
    >
      <span className='strike-sweep' data-done={done || undefined}>
        {text}
      </span>
      {status === 'active' && <span className='sr-only'> (in progress)</span>}
    </label>
  );
}
