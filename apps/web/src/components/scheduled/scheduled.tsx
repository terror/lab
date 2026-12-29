import { StartComposer } from '@/components/composer/start-composer';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { LoadError } from '@/components/shared/load-error';
import { Options } from '@/components/shared/options';
import { Samples } from '@/components/shared/samples';
import { Dot } from '@/components/ui/dot';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { ListRow, ListSkeleton } from '@/components/ui/list-row';
import { LiveMark } from '@/components/ui/live-mark';
import { Page, PageHeader } from '@/components/ui/page';
import { SectionHeading } from '@/components/ui/section-heading';
import { TaskClock } from '@/components/ui/task-clock';
import { useSampleSupport } from '@/lib/data/capabilities';
import {
  conversationsQueryKey,
  useUnreadChats,
} from '@/lib/data/conversations';
import { scheduledSamples } from '@/lib/data/samples';
import {
  type ScheduledTask,
  changeTask,
  deleteTask,
  runTask,
  schedulesQueryOptions,
  useScheduleAction,
} from '@/lib/data/schedules';
import { useMoment } from '@/lib/feel/moment';
import { emptyCopy } from '@/lib/feel/voice';
import { useCurrentPath } from '@/lib/location';
import { untilRun } from '@/lib/time';
import { cn } from '@/lib/utils';
import { runEndingTitles } from '@lab/protocol/alerts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { History } from 'lucide-react';
import { type Ref, useRef, useState } from 'react';

import { RunsSheet } from './runs-sheet';
import { TaskDialog } from './task-dialog';
import { taskSchedule } from './task-words';

function rank(task: ScheduledTask) {
  if (!task.enabled) {
    return 2;
  }

  return problem(task) || task.unread ? 0 : 1;
}

function nextRun({ nextRunAt }: ScheduledTask) {
  return nextRunAt ? Date.parse(nextRunAt) : Number.POSITIVE_INFINITY;
}

function ordered(tasks: readonly ScheduledTask[]) {
  return tasks.toSorted((first, second) => {
    const order = rank(first) - rank(second);

    return order || (nextRun(first) < nextRun(second) ? -1 : 1);
  });
}

function progress({ lastRunAt, nextRunAt }: ScheduledTask, now: number) {
  if (!lastRunAt || !nextRunAt) {
    return undefined;
  }

  const last = Date.parse(lastRunAt);

  return (now - last) / (Date.parse(nextRunAt) - last);
}

function problem({ failure, lastError }: ScheduledTask) {
  if (lastError) {
    return { label: 'Missed a run', reason: lastError };
  }

  return failure
    ? { label: 'Last run failed', reason: runEndingTitles[failure] }
    : undefined;
}

function Problem({ now, task }: { now: number; task: ScheduledTask }) {
  const found = problem(task);

  if (!found || !task.lastRunAt) {
    return null;
  }

  return (
    <span className='mt-0.5 text-xs text-pretty text-muted-foreground'>
      <span className='font-medium text-status-attention-ink'>
        {found.label} {untilRun(task.lastRunAt, now)}
      </span>
      {` · ${found.reason}`}
    </span>
  );
}

function TaskSummary({
  now,
  task,
  turns,
}: {
  now: number;
  task: ScheduledTask;
  turns: number;
}) {
  return (
    <>
      {task.running ? (
        <LiveMark className='size-4' state='thinking' />
      ) : (
        <TaskClock
          className={cn(problem(task) && 'text-status-attention-ink')}
          paused={!task.enabled}
          progress={progress(task, Math.floor(now / 60_000) * 60_000)}
          since={task.lastRunAt ?? undefined}
          turns={turns}
        />
      )}
      <span className='flex min-w-0 flex-col'>
        <span
          className={cn(
            'truncate font-medium',
            !task.enabled && 'text-muted-foreground'
          )}
        >
          {task.title}
        </span>
        <span className='text-balance text-muted-foreground'>
          {taskSchedule(task, now)}
          {task.quiet && '\u00a0· Only changes'}
          {task.computer === 'mac' && '\u00a0· On your Mac'}
        </span>
        <Problem now={now} task={task} />
      </span>
      {task.running && <span className='sr-only'>Running</span>}
      {task.unread && <span className='sr-only'>Unread</span>}
    </>
  );
}

function TaskRow({ now, task }: { now: number; task: ScheduledTask }) {
  const navigate = useNavigate();
  const currentPath = useCurrentPath();

  const toggle = useScheduleAction(changeTask);
  const queryClient = useQueryClient();

  const run = useScheduleAction(runTask, async ({ task: ran }) => {
    await queryClient.invalidateQueries({ queryKey: conversationsQueryKey });

    if (ran.conversationId !== null && currentPath() === '/scheduled') {
      await navigate({ params: { id: ran.conversationId }, to: '/c/$id' });
    }
  });
  const remove = useScheduleAction(deleteTask);

  const [confirming, setConfirming] = useState(false);

  const winds = useMoment('places.wind').on;

  const [wound, setWound] = useState({ enabled: task.enabled, turns: 0 });

  if (wound.enabled !== task.enabled) {
    setWound({
      enabled: task.enabled,
      turns: task.enabled && winds ? wound.turns + 1 : wound.turns,
    });
  }

  const [editing, setEditing] = useState(false);

  const [reviewing, setReviewing] = useState(false);

  const summary = <TaskSummary now={now} task={task} turns={wound.turns} />;

  const status = task.unread && !problem(task) && <Dot tone='attention' />;

  const actions = (
    <>
      <IconButton
        label={`Runs of ${task.title}`}
        onClick={() => setReviewing(true)}
        size='icon-sm'
        tip='Runs'
      >
        <History aria-hidden='true' />
      </IconButton>
      <RunsSheet
        now={now}
        onOpenChange={setReviewing}
        open={reviewing}
        task={task}
      />
      <TaskDialog onOpenChange={setEditing} open={editing} task={task} />
      <Options name={task.title}>
        <DropdownMenuItem onSelect={() => setEditing(true)}>
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run.mutate(task.id)}>
          Run now
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            toggle.mutate({ enabled: !task.enabled, id: task.id })
          }
        >
          {task.enabled ? 'Pause' : 'Resume'}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => setConfirming(true)}
          variant='destructive'
        >
          Delete
        </DropdownMenuItem>
      </Options>
      <ConfirmDialog
        action='Delete'
        description='This can’t be undone. To stop it for a while, pause it instead.'
        onConfirm={() => remove.mutate(task.id)}
        onOpenChange={setConfirming}
        open={confirming}
        title={`Delete ${task.title}?`}
      />
    </>
  );

  if (task.conversationId === null) {
    return (
      <ListRow actions={actions} status={status}>
        {summary}
      </ListRow>
    );
  }

  return (
    <ListRow actions={actions} asChild status={status}>
      <Link
        params={{ id: task.conversationId }}
        search={
          task.unread && task.latestEntryId !== null
            ? { at: task.latestEntryId }
            : undefined
        }
        to='/c/$id'
      >
        {summary}
      </Link>
    </ListRow>
  );
}

function NoTasks({ onPick }: { onPick: () => void }) {
  const { data: support, isLoadingError } = useSampleSupport(true);

  const copy = emptyCopy('tasks');

  if (isLoadingError) {
    return <EmptyState {...copy} />;
  }

  return (
    <div className='flex flex-col gap-3 text-sm'>
      <p>{copy.title}</p>
      {support && (
        <Samples
          draft='scheduled'
          onPick={onPick}
          samples={scheduledSamples(support.ready)}
        />
      )}
    </div>
  );
}

function SchedulePrompt({ inputRef }: { inputRef: Ref<HTMLTextAreaElement> }) {
  return (
    <StartComposer
      draft='scheduled'
      inputRef={inputRef}
      placeholder='Schedule a task…'
      prompt={(content) => `Schedule this task: ${content}`}
    />
  );
}

export function Scheduled() {
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = (useUnreadChats().data?.runs?.length ?? 0) > 0;

  const schedules = useQuery({
    ...schedulesQueryOptions,
    refetchInterval: ({ state }) =>
      busy || state.data?.tasks.some(({ running }) => running) ? 2_000 : 60_000,
  });

  const tasks = ordered(schedules.data?.tasks ?? []);

  return (
    <div className='min-h-0 flex-1 overflow-y-auto'>
      <Page>
        <PageHeader
          description='Lab runs these on a schedule in the chat where you set them up.'
          title='Scheduled'
        />
        <SchedulePrompt inputRef={input} />
        <section className='flex flex-col gap-2'>
          <SectionHeading>Tasks</SectionHeading>
          {schedules.isPending && <ListSkeleton />}
          {schedules.isLoadingError && (
            <LoadError
              onRetry={() => schedules.refetch()}
              subject='scheduled tasks'
            />
          )}
          {schedules.isSuccess && tasks.length === 0 && (
            <NoTasks onPick={() => input.current?.focus()} />
          )}
          <ul className='flex flex-col gap-0.5'>
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                now={schedules.dataUpdatedAt}
                task={task}
              />
            ))}
          </ul>
        </section>
      </Page>
    </div>
  );
}
