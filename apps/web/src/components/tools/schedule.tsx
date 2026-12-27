import { TaskClock } from '@/components/ui/task-clock';
import { untilRun } from '@lab/client/time';
import type { ToolDetails } from '@lab/server/schemas';
import { Link } from '@tanstack/react-router';
import { CalendarClock } from 'lucide-react';
import { useEffect, useState } from 'react';

import { counted, declined, namedTitle, text } from './format';
import { PreviewList, PreviewPassage } from './previews';
import type { ToolRenderers, TypedView } from './types';

type Task = ToolDetails<'schedule_list'>['tasks'][number];

type View = TypedView<
  'schedule_create' | 'schedule_delete' | 'schedule_update'
>;

function upcoming({ enabled, nextRunAt }: Task, now = Date.now()) {
  if (!enabled) {
    return 'Paused';
  }

  return nextRunAt && Date.parse(nextRunAt) > now
    ? `Next run ${untilRun(nextRunAt, now)}`
    : undefined;
}

function schedule(task: Task) {
  return [task.description, upcoming(task), task.quiet && 'Only changes']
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
      <span className='truncate'>{upcoming(task) ?? task.description}</span>
    </Link>
  );
}

function taskPreview(describe: (task: Task) => string) {
  return ({ details }: View) => {
    const task = details?.task;

    if (!task) {
      return undefined;
    }

    return (
      <div className='flex flex-col gap-1.5'>
        <p className='text-sm text-muted-foreground'>{describe(task)}</p>
        <PreviewPassage>{task.prompt}</PreviewPassage>
      </div>
    );
  };
}

function approvedTask({ details }: View, live: boolean) {
  return details?.task && <Scheduled live={live} task={details.task} />;
}

const taskTitle = namedTitle(({ details }: View) => details?.task?.title, {
  unnamed: 'a task',
});

export const scheduleRenderers = {
  schedule_create: {
    approved: approvedTask,
    icon: CalendarClock,
    preview: taskPreview(schedule),
    title: declined(
      taskTitle('Scheduling a task', 'Scheduled'),
      'Didn’t schedule a task'
    ),
  },
  schedule_delete: {
    icon: CalendarClock,
    preview: taskPreview(({ description }) => description),
    title: declined(
      taskTitle('Deleting a scheduled task', 'Deleted'),
      'Didn’t delete a scheduled task'
    ),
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
  },
  schedule_unchanged: {
    icon: CalendarClock,
    preview: ({ details }) =>
      details && <PreviewPassage>{details.note}</PreviewPassage>,
    title: ({ active }) =>
      active ? 'Checking for changes' : 'Found nothing new',
  },
  schedule_update: {
    approved: approvedTask,
    icon: CalendarClock,
    preview: taskPreview(schedule),
    title: declined(
      taskTitle('Updating a scheduled task', 'Updated'),
      'Didn’t change a scheduled task'
    ),
  },
} satisfies Partial<ToolRenderers>;
