import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Dot } from '@/components/ui/dot';
import {
  type TraceAction,
  type TraceTurn,
  errorOf,
  failureGroups,
} from '@/lib/chat/trace';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

import { actionTitle } from './text';

const rowClass =
  'w-full justify-start gap-2 rounded-menu px-3 text-left font-normal focus-ring-inset pointer-coarse:min-h-11';

function laneOf({ step }: TraceAction) {
  return step.agent?.title ?? 'Lab';
}

function what(action: TraceAction) {
  const error = errorOf(action).slice(0, 200);

  return action.call ? `${actionTitle(action)}: ${error}` : error;
}

function Line({
  children,
  stopped,
  where,
}: {
  children: ReactNode;
  stopped: boolean;
  where: string;
}) {
  return (
    <>
      <Dot tone='failed' />
      <span className='min-w-0 flex-1 truncate'>{children}</span>
      <span className='max-w-40 shrink-0 truncate text-muted-foreground max-lg:hidden'>
        {where}
      </span>
      <span
        className={cn(
          'w-16 shrink-0 text-right',
          stopped ? 'text-destructive' : 'text-muted-foreground'
        )}
      >
        {stopped ? 'Stopped' : 'Carried on'}
      </span>
    </>
  );
}

function Failure({
  action,
  onSelect,
}: {
  action: TraceAction;
  onSelect: (key: string) => void;
}) {
  return (
    <Button
      className={rowClass}
      onClick={() => onSelect(action.key)}
      size='sm'
      variant='ghost'
    >
      <Line stopped={action.stopped} where={laneOf(action)}>
        {what(action)}
      </Line>
    </Button>
  );
}

function RepeatedFailure({
  first,
  group,
  onSelect,
}: {
  first: TraceAction;
  group: readonly TraceAction[];
  onSelect: (key: string) => void;
}) {
  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button className={rowClass} size='sm' variant='ghost'>
          <Line
            stopped={group.some(({ stopped }) => stopped)}
            where={`${group.length} times`}
          >
            {what(first)}
          </Line>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className='pl-4'>
        {group.map((action) => (
          <Failure action={action} key={action.key} onSelect={onSelect} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function FailureList({
  onSelect,
  turns,
}: {
  onSelect: (key: string) => void;
  turns: readonly TraceTurn[];
}) {
  const groups = failureGroups(turns);

  if (groups.length === 0) {
    return undefined;
  }

  return (
    <section className='flex max-h-48 shrink-0 flex-col overflow-y-auto border-b px-3 py-2.5'>
      <h3 className='px-3 pb-1 text-xs font-medium'>
        {plural(groups.flat().length, 'step')} failed
      </h3>
      {groups.map((group) => {
        const [first] = group;

        if (!first) {
          return undefined;
        }

        return group.length === 1 ? (
          <Failure action={first} key={first.key} onSelect={onSelect} />
        ) : (
          <RepeatedFailure
            first={first}
            group={group}
            key={first.key}
            onSelect={onSelect}
          />
        );
      })}
    </section>
  );
}
