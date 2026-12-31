import { TaskClock } from '@/components/ui/task-clock';
import { capitalized } from '@/lib/format';
import { dayTime, untilRun } from '@/lib/time';
import type { ToolDetails } from '@lab/protocol/details';
import { Link } from '@tanstack/react-router';
import { CalendarClock } from 'lucide-react';
import { useEffect, useState } from 'react';

import { counted, namedTitle, text } from './format';
import { PreviewList, PreviewPassage } from './previews';
import type { ToolRenderers, TypedView } from './types';

type Task = ToolDetails<'schedule_list'>['tasks'][number];

type View = TypedView<
  'schedule_create' | 'schedule_delete' | 'schedule_run' | 'schedule_update'
>;

const runWords = {
  done: undefined,
  failed: 'Failed',
  quiet: 'Nothing new',
  running: 'Running',
  skipped: 'Skipped',
} as const;

function upcoming({ enabled, nextRunAt }: Task, now = Date.now()) {
  if (!enabled) {
    return 'Paused';
  }

  return nextRunAt && Date.parse(nextRunAt) > now
    ? `Next run ${untilRun(nextRunAt, now)}`
    : undefined;
}

function schedule(task: Task) {
  return [
    task.description,
    upcoming(task),
    task.quiet && 'Only changes',
    task.computer === 'mac' && 'On your Mac',
  ]
    .filter(Boolean)
    .join(' · ');
}

function Scheduled({ live, task }: { live: boolean; task: Task }) {
  const [turns, setTurns] = useState(0);

  useEffect(() => {
    if (!live) {
      return undefined;
    }

    const frame = requestAnimationFrame(() => setTurns(1));

    return () => cancelAnimationFrame(frame);
  }, [live]);

  return (
    <Link
      className='flex min-w-0 items-center gap-1.5 transition-colors hover:text-muted-foreground'
      to='/scheduled'
    >
      <TaskClock paused={!task.enabled} turns={turns} />
      <span className='truncate'>{upcoming(task) ?? 'Scheduled'}</span>
    </Link>
  );
}

function taskPreview(describe: (task: Task) => string) {
  return ({ details }: View) => {
    if (!details) {
      return undefined;
    }

    const { task } = details;

    return (
      <div className='flex flex-col gap-1.5'>
        <p className='text-sm text-muted-foreground'>{describe(task)}</p>
        <PreviewPassage>{task.prompt}</PreviewPassage>
      </div>
    );
  };
}

function approvedTask({ details }: View, live: boolean) {
  const task = details?.task;

  return (
    task && {
      answer: <Scheduled live={live} task={task} />,
      prompt: task.description,
    }
  );
}

const taskTitle = namedTitle(({ details }: View) => details?.task.title, {
  unnamed: 'a task',
});

export const scheduleRenderers = {
  schedule_create: {
    approved: approvedTask,
    icon: CalendarClock,
    preview: taskPreview(schedule),
    title: taskTitle('Scheduling a task', 'Scheduled'),
    work: 'thinking',
  },
  schedule_delete: {
    icon: CalendarClock,
    preview: taskPreview(({ description }) => description),
    title: taskTitle('Deleting a scheduled task', 'Deleted'),
    work: 'thinking',
  },
  schedule_list: {
    icon: CalendarClock,
    preview: ({ details }) => {
      if (!details) {
        return undefined;
      }

      return (
        <PreviewList
          items={details.tasks.map((task) => ({
            key: String(task.id),
            label: text(task.title) ?? 'Untitled task',
            meta: schedule(task),
          }))}
        />
      );
    },
    summary: ({ details }) => counted(details?.count, 'task'),
    title: ({ active }) =>
      active ? 'Listing scheduled tasks' : 'Listed scheduled tasks',
    work: 'thinking',
  },
  schedule_run: {
    icon: CalendarClock,
    preview: taskPreview(({ description }) => description),
    title: taskTitle('Running a scheduled task', 'Started'),
    work: 'thinking',
  },
  schedule_runs: {
    icon: CalendarClock,
    preview: ({ details }) =>
      details && (
        <PreviewList
          items={details.runs.map(({ startedAt, status }) => ({
            key: startedAt,
            label: capitalized(Object.values(dayTime(startedAt)).join(', ')),
            meta: runWords[status],
          }))}
        />
      ),
    summary: ({ details }) => counted(details?.count, 'run'),
    title: ({ active }) =>
      active ? 'Checking past runs' : 'Checked past runs',
    work: 'thinking',
  },
  schedule_unchanged: {
    icon: CalendarClock,
    preview: ({ details }) =>
      details && <PreviewPassage>{details.note}</PreviewPassage>,
    quiet: true,
    title: ({ active }) =>
      active ? 'Checking for changes' : 'Found nothing new',
    work: 'thinking',
  },
  schedule_update: {
    approved: approvedTask,
    declined: 'Didn’t change a scheduled task',
    icon: CalendarClock,
    preview: taskPreview(schedule),
    title: taskTitle('Updating a scheduled task', 'Updated'),
    work: 'thinking',
  },
} satisfies Partial<ToolRenderers>;
