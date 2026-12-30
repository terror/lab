import { Card } from '@/components/ui/card';
import { CollapsibleTrigger } from '@/components/ui/collapsible';
import { ProgressCount } from '@/components/ui/progress-count';
import { StatusIcon } from '@/components/ui/status-icon';
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace';
import { fade, spring, stagger } from '@/lib/feel/motion';
import { plural } from '@/lib/format';
import { ChevronRight, Split } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import type { ReactNode } from 'react';

export const states = {
  done: { label: 'Done', line: undefined },
  failed: { label: 'Failed', line: 'error' },
  running: { label: 'Running', line: undefined },
  stopped: { label: 'Stopped', line: 'pending' },
} as const;

export type SubagentState = keyof typeof states;

export function SubagentLine({
  index,
  state,
  title,
}: {
  index: number;
  state: SubagentState;
  title: string;
}) {
  const { label, line } = states[state];

  return (
    <TraceLine className='h-6.5' status={line}>
      <TraceIcon className='relative'>
        <AnimatePresence initial={false}>
          <m.span
            key={state}
            animate={{ opacity: 1, scale: 1 }}
            className='absolute inset-0 flex items-center justify-center'
            exit={{ opacity: 0, scale: 0 }}
            initial={{ opacity: 0, scale: 0.6 }}
            transition={{
              ...fade.fast,
              delay: index * stagger,
              scale: { ...spring.pop, delay: index * stagger },
            }}
          >
            <StatusIcon status={state} />
          </m.span>
        </AnimatePresence>
      </TraceIcon>
      <TraceTitle>{title}</TraceTitle>
      <span className='sr-only'>{label}</span>
    </TraceLine>
  );
}

export function SubagentCard({
  children,
  done,
  note,
  onOpenChange,
  open,
  total,
}: {
  children: ReactNode;
  done: number;
  note?: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  total: number;
}) {
  return (
    <Card className='gap-0 py-3.5' variant='inset'>
      <TraceCollapsible onOpenChange={onOpenChange} open={open}>
        <CollapsibleTrigger className='group/lanes flex w-full items-center gap-2 rounded-control text-left text-sm'>
          <Split aria-hidden='true' className='size-4 text-muted-foreground' />
          <span className='min-w-0 truncate font-medium'>
            {plural(total, 'subagent')}
          </span>
          <span className='ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums'>
            <ProgressCount done={done} total={total} />
            {note}
          </span>
          <ChevronRight
            aria-hidden='true'
            className='size-4 text-muted-foreground transition-transform group-aria-expanded/lanes:rotate-90'
          />
        </CollapsibleTrigger>
        <div className='-mx-2'>
          <TraceCollapsibleContent className='mt-2 mb-0 ml-0 border-l-0 pr-0 pl-0'>
            <ul className='flex flex-col px-2'>{children}</ul>
          </TraceCollapsibleContent>
        </div>
      </TraceCollapsible>
    </Card>
  );
}
