import { untilRun } from '@/lib/time';
import type { ToolDetails } from '@lab/server/schemas';
import { CalendarClock } from 'lucide-react';

import { counted, declined, namedTitle, text } from './format';
import { PreviewList, PreviewPassage } from './previews';
import type { ToolRenderers, TypedView } from './types';

type Task = ToolDetails<'schedule_delete'>['task'];

type View = TypedView<
  'schedule_create' | 'schedule_delete' | 'schedule_update'
>;

function schedule({ description, enabled, nextRunAt }: Task) {
  if (!enabled) {
    return `${description} · Paused`;
  }

  return nextRunAt
    ? `${description} · Next run ${untilRun(nextRunAt)}`
    : description;
}

function taskPreview({ details }: View) {
  const task = details?.task;

  if (!task) {
    return undefined;
  }

  return (
    <div className='flex flex-col gap-1.5'>
      <p className='text-sm text-muted-foreground'>{schedule(task)}</p>
      <PreviewPassage>{task.prompt}</PreviewPassage>
    </div>
  );
}

const taskTitle = namedTitle(({ details }: View) => details?.task?.title, {
  unnamed: 'a task',
});

export const scheduleRenderers = {
  schedule_create: {
    icon: CalendarClock,
    preview: taskPreview,
    title: declined(
      taskTitle('Scheduling a task', 'Scheduled'),
      'Didn’t schedule a task'
    ),
  },
  schedule_delete: {
    icon: CalendarClock,
    preview: taskPreview,
    title: taskTitle('Deleting a scheduled task', 'Deleted'),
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
  schedule_update: {
    icon: CalendarClock,
    preview: taskPreview,
    title: declined(
      taskTitle('Updating a scheduled task', 'Updated'),
      'Didn’t change a scheduled task'
    ),
  },
} satisfies Partial<ToolRenderers>;
