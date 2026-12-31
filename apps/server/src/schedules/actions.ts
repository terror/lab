import { assertNever } from '@lab/protocol/assert';
import { type ScheduledTask, computerPlaces } from '@lab/protocol/details';
import {
  SCHEDULE_CRON_LENGTH,
  SCHEDULE_PROMPT_LENGTH,
  SCHEDULE_TITLE_LENGTH,
  TIMEZONE_LENGTH,
} from '@lab/protocol/lengths';
import { onceAt, scheduleWords } from '@lab/protocol/schedules';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { action } from '../actions/action';
import { ownerTimezone } from '../core/timezone';
import { found } from '../http/found';
import { plainText } from '../http/validator';
import { runNow } from './scheduler';
import {
  type ScheduleInput,
  createTask,
  cronError,
  deleteTask,
  findTask,
  listTasks,
  updateTask,
} from './service';

const id = z.number().int().min(1).describe('The scheduled task id.');

export const scheduleFields = z.object({
  computer: z
    .enum(computerPlaces)
    .optional()
    .describe(
      "The computer its runs use: cloud for Lab's computer, or mac for the user's own Mac. Leave it out to use Lab's computer, which is always on. Pass mac only when the user wants that, because runs then need the Lab app open on it."
    ),
  cron: z
    .string()
    .max(SCHEDULE_CRON_LENGTH)
    .describe(
      'When the task runs, in its timezone: a five-field cron expression (minute hour day month weekday) to repeat, or a date and time like 2027-01-31T09:00 to run once. Use a date for anything that happens once, such as a reminder on Friday.'
    ),
  description: plainText
    .trim()
    .min(1)
    .max(100)
    .describe(
      'A short human description of the schedule, like "Every weekday at 9am" or "Once on Friday, January 1 at 3pm".'
    ),
  prompt: plainText
    .trim()
    .min(1)
    .max(SCHEDULE_PROMPT_LENGTH)
    .describe(
      'The message Lab sends itself each time the task runs. Write it as a complete request.'
    ),
  quiet: z
    .boolean()
    .optional()
    .describe(
      'True tells the user only when a run finds something new or different. Use it when they ask to be told if something changes or happens, such as a price drop. Leave it out for briefs, summaries and reminders, which they want every time.'
    ),
  timezone: z
    .string()
    .min(1)
    .max(TIMEZONE_LENGTH)
    .optional()
    .describe("An IANA timezone. Defaults to the user's timezone."),
  title: plainText
    .trim()
    .min(1)
    .max(SCHEDULE_TITLE_LENGTH)
    .describe('A short name for the task.'),
} satisfies Record<keyof ScheduleInput, z.ZodType>);

const creation = scheduleFields.partial({ description: true });

export const MISSING = 'Scheduled task not found';

export async function requireTask(ownerId: string, taskId: number) {
  return found(await findTask(ownerId, taskId), MISSING);
}

export function line(task: ScheduledTask) {
  const waits =
    onceAt(task.cron) && task.lastRunAt ? 'already ran' : 'not scheduled';

  const state = task.enabled ? `next run ${task.nextRunAt ?? waits}` : 'paused';

  const facts = [
    task.cron,
    task.timezone,
    state,
    ...(task.quiet ? ['tells the user only about changes'] : []),
    ...(task.computer === 'mac' ? ["runs on the user's Mac"] : []),
  ];

  return `[${task.id}] ${task.title}: ${task.description} (${facts.join(', ')})`;
}

export const scheduleList = action({
  effect: 'read',
  name: 'schedule_list',
  input: z.object({}),
  run: async ({ ownerId }) => {
    const tasks = await listTasks(ownerId);

    return { count: tasks.length, tasks };
  },
  say: ({ tasks }) => tasks.map(line).join('\n') || 'No scheduled tasks.',
});

export async function planned(
  ownerId: string,
  { description, timezone, ...task }: z.output<typeof creation>
) {
  const zone = timezone ?? (await ownerTimezone(ownerId));

  const invalid = cronError(task.cron, zone);

  if (invalid) {
    throw new HTTPException(400, { message: invalid });
  }

  const words = scheduleWords(task.cron, zone);

  return {
    ...task,
    description:
      (onceAt(task.cron) ? words : undefined) ??
      description ??
      words ??
      `On the schedule ${task.cron}`,
    timezone: zone,
  };
}

export const scheduleCreate = action({
  effect: 'change',
  name: 'schedule_create',
  input: creation,
  run: async (by, input) => ({
    task: await createTask(by, await planned(by.ownerId, input)),
  }),
  say: ({ task }) => `Scheduled ${line(task)}.`,
});

export const scheduleUpdate = action({
  effect: 'change',
  name: 'schedule_update',
  input: scheduleFields.partial().extend({
    enabled: z
      .boolean()
      .optional()
      .describe('False pauses the task, true resumes it.'),
    id,
  }),
  run: async ({ ownerId }, { id: taskId, ...change }) => {
    const result = await updateTask(ownerId, taskId, change);

    switch (result.kind) {
      case 'invalid':
        throw new HTTPException(400, { message: result.message });
      case 'missing':
        throw new HTTPException(404, { message: MISSING });
      case 'updated':
        return { task: result.task };
      default:
        return assertNever(result);
    }
  },
  say: ({ task }) => `Updated ${line(task)}.`,
});

export const scheduleRun = action({
  effect: 'change',
  name: 'schedule_run',
  input: z.object({ id }),
  limit: 'messages',
  run: async ({ key, ownerId }, { id: taskId }) => ({
    task: found(await runNow(ownerId, taskId, key), MISSING),
  }),
  say: ({ task }) => `Started ${line(task)}.`,
});

export const scheduleDelete = action({
  effect: 'remove',
  name: 'schedule_delete',
  input: z.object({ id }),
  run: async ({ ownerId }, { id: taskId }) => ({
    task: found(await deleteTask(ownerId, taskId), MISSING),
  }),
  say: ({ task }) => `Deleted ${line(task)}.`,
});
