import { CompactLoadError } from '@/components/shared/load-error';
import { MorePages } from '@/components/shared/load-more';
import { Button } from '@/components/ui/button';
import { ClampedText } from '@/components/ui/clamped-text';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Dot } from '@/components/ui/dot';
import { ListSkeleton } from '@/components/ui/list-row';
import { LiveMark } from '@/components/ui/live-mark';
import { Pills } from '@/components/ui/pills';
import { SectionHeading } from '@/components/ui/section-heading';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { conversationsQueryKey } from '@/lib/data/conversations';
import { appendDraft } from '@/lib/data/drafts';
import { useRefreshMutation } from '@/lib/data/mutations';
import { pagedList } from '@/lib/data/paged-list';
import {
  type ScheduledTask,
  type TaskRun,
  changeTask,
  runTask,
  schedulesQueryOptions,
  taskRunsQueryOptions,
  useScheduleAction,
} from '@/lib/data/schedules';
import { restoreFromTrash, trashedQueryKeys } from '@/lib/data/trash';
import { plural } from '@/lib/format';
import { usePhone } from '@/lib/media';
import { dayTime } from '@/lib/time';
import { cn } from '@/lib/utils';
import { runEndingTitles } from '@lab/client/alerts';
import { assertNever } from '@lab/protocol/assert';
import type { RunEnding } from '@lab/protocol/schemas';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';

import { noRuns, runGroups, taskSchedule } from './task-words';

const tellOptions = [
  { label: 'Every run', value: 'every' },
  { label: 'Only changes', value: 'changes' },
] as const;

const endings: Partial<Record<string, string>> =
  runEndingTitles satisfies Record<RunEnding, string>;

function when(run: TaskRun) {
  const { day, time } = dayTime(run.startedAt);

  return `${day.charAt(0).toUpperCase()}${day.slice(1)} ${time}`;
}

function result({ quiet, status, text }: TaskRun) {
  switch (status) {
    case 'done':
      return text || 'Finished';
    case 'failed':
      return endings[text ?? ''] ?? runEndingTitles.faulted;
    case 'quiet':
      return text ?? 'Nothing new';
    case 'running':
      return quiet ? 'Checking now' : 'Running now';
    case 'skipped':
      return text ?? 'Skipped';
    default:
      return assertNever(status);
  }
}

function broke({ status }: TaskRun) {
  return status === 'failed' || status === 'skipped';
}

function QuietRuns({ runs }: { runs: readonly TaskRun[] }) {
  return (
    <Collapsible className='group/quiet'>
      <CollapsibleTrigger className='flex w-full items-center gap-1.5 rounded-menu px-3 py-2 text-left text-muted-foreground focus-ring-inset transition-colors hover:bg-muted'>
        <span className='min-w-0 flex-1'>
          Nothing new · {plural(runs.length, 'check')}
        </span>
        <ChevronRight
          aria-hidden='true'
          className='size-4 shrink-0 transition-transform group-data-[state=open]/quiet:rotate-90'
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className='flex flex-col gap-1 px-3 pb-2 text-xs text-muted-foreground'>
          {runs.map((run) => (
            <li key={run.id}>
              {when(run)} · {result(run)}
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function RunResult({
  chat,
  onOpen,
  onRetry,
  run,
  times,
}: {
  chat: number | null;
  onOpen: () => void;
  onRetry: (() => void) | undefined;
  run: TaskRun;
  times: number;
}) {
  const content = (
    <>
      {run.status === 'running' && (
        <LiveMark className='mt-0.5 size-4 shrink-0' state='thinking' />
      )}
      <span className='flex min-w-0 flex-1 flex-col'>
        <span className='text-xs text-muted-foreground'>
          {when(run)}
          {times > 1 && ` · ${times} times`}
        </span>
        <span
          className={cn(
            'line-clamp-2',
            broke(run) && 'text-status-attention-ink'
          )}
        >
          {result(run)}
        </span>
      </span>
      {run.unread && !broke(run) && (
        <>
          <Dot className='mt-1' tone='attention' />
          <span className='sr-only'>Unread</span>
        </>
      )}
    </>
  );

  const layout = 'flex min-w-0 flex-1 items-start gap-2 px-3 py-2';

  return (
    <div className='flex items-center'>
      {chat === null || run.entryId === null ? (
        <div className={layout}>{content}</div>
      ) : (
        <Link
          className={cn(
            layout,
            'rounded-menu focus-ring-inset transition-colors hover:bg-muted'
          )}
          onClick={onOpen}
          params={{ id: chat }}
          search={{ at: run.entryId }}
          state={{ visit: run.id }}
          to='/c/$id'
        >
          {content}
        </Link>
      )}
      {onRetry && broke(run) && (
        <Button onClick={onRetry} size='sm' variant='ghost'>
          Retry
        </Button>
      )}
    </div>
  );
}

function Runs({ onOpen, task }: { onOpen: () => void; task: ScheduledTask }) {
  const list = pagedList(useInfiniteQuery(taskRunsQueryOptions(task.id)));

  const retry = useRefreshMutation(runTask, {
    invalidate: [schedulesQueryOptions.queryKey, conversationsQueryKey],
  });

  switch (list.status) {
    case 'failed':
      return <CompactLoadError onRetry={list.retry} subject='runs' />;
    case 'loading':
      return <ListSkeleton />;
    case 'ready': {
      const groups = runGroups(list.items);

      return (
        <>
          {groups.length === 0 && (
            <p className='text-muted-foreground'>{noRuns(task)}</p>
          )}
          <ul className='-mx-3 flex flex-col gap-0.5'>
            {groups.map((runs, index) => (
              <li key={runs[0].id}>
                {runs[0].status === 'quiet' ? (
                  <QuietRuns runs={runs} />
                ) : (
                  <RunResult
                    chat={task.conversationId}
                    onOpen={onOpen}
                    onRetry={
                      index === 0 && !retry.isPending
                        ? () => retry.mutate(task.id)
                        : undefined
                    }
                    run={runs[0]}
                    times={runs.length}
                  />
                )}
              </li>
            ))}
          </ul>
          <MorePages list={list} subject='earlier runs' />
        </>
      );
    }
    default:
      return assertNever(list);
  }
}

function Trashed({ chat }: { chat: number }) {
  const restore = useRefreshMutation(restoreFromTrash, {
    invalidate: [...trashedQueryKeys, schedulesQueryOptions.queryKey],
  });

  return (
    <div className='flex flex-col items-start gap-2'>
      <p className='text-muted-foreground'>
        This task’s chat is in the Trash, so it can’t run.
      </p>
      <Button
        disabled={restore.isPending}
        onClick={() => restore.mutate({ id: chat, kind: 'conversation' })}
        size='sm'
        variant='outline'
      >
        Restore chat
      </Button>
    </div>
  );
}

export function RunsSheet({
  now,
  onOpenChange,
  open,
  task,
}: {
  now: number;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  task: ScheduledTask;
}) {
  const phone = usePhone();
  const navigate = useNavigate();

  const tell = useScheduleAction(changeTask);

  const quiet = tell.isPending ? tell.variables.quiet : task.quiet;

  const { conversationId, trashedChatId } = task;

  const change = (id: number) => {
    onOpenChange(false);
    appendDraft(id, `Change the “${task.title}” task: `);

    void navigate({
      params: { id },
      state: { write: Date.now() },
      to: '/c/$id',
    });
  };

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className={
          phone
            ? 'max-h-4/5 gap-0 overflow-y-auto rounded-t-dialog'
            : 'gap-0 overflow-y-auto'
        }
        side={phone ? 'bottom' : 'right'}
      >
        <SheetHeader className='pr-12'>
          <SheetTitle>{task.title}</SheetTitle>
          <SheetDescription>{taskSchedule(task, now)}</SheetDescription>
        </SheetHeader>
        <div className='flex flex-col gap-4 px-4 pb-4'>
          <div className='flex flex-col items-start gap-2'>
            <div className='w-full rounded-card bg-muted p-3'>
              <ClampedText>{task.prompt}</ClampedText>
            </div>
            {conversationId !== null && (
              <Button
                onClick={() => change(conversationId)}
                size='sm'
                variant='outline'
              >
                Change
              </Button>
            )}
          </div>
          <section>
            <SectionHeading>Tell me</SectionHeading>
            <Pills
              className='-mx-1'
              label='Tell me'
              onValueChange={(value) =>
                tell.mutate({ id: task.id, quiet: value === 'changes' })
              }
              options={tellOptions}
              value={quiet ? 'changes' : 'every'}
            />
          </section>
          <section>
            <SectionHeading>Runs</SectionHeading>
            {trashedChatId === null ? (
              <Runs onOpen={() => onOpenChange(false)} task={task} />
            ) : (
              <Trashed chat={trashedChatId} />
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
