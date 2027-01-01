import { mcpDescriptions } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { computerPlaces } from '@lab/protocol/details';
import {
  SCHEDULE_CRON_LENGTH,
  SCHEDULE_PROMPT_LENGTH,
  SCHEDULE_TITLE_LENGTH,
  TIMEZONE_LENGTH,
} from '@lab/protocol/lengths';
import { onceAt, scheduleWords } from '@lab/protocol/schedules';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { handRouted, operation } from '../actions/operation';
import { ownerTimezone } from '../core/timezone';
import { found } from '../http/found';
import { plainText, positiveId } from '../http/validator';
import { savedTask } from './answers';
import { runNow } from './scheduler';
import {
  type ScheduleInput,
  checkEdit,
  createTask,
  cronError,
  deleteTask,
  findTask,
  listTasks,
  updateTask,
} from './service';
import { changedSummary, createdSummary, line, nextTime } from './words';

const id = z.number().int().min(1).describe('The scheduled task id.');

const scheduleFields = z.object({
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

export const taskNumber = positiveId.describe(
  'Number of the task, from `lab schedules`'
);

export const takes = { id: 'task' };

const oneTask = z.object({ task: savedTask });

const creation = scheduleFields.partial({ description: true });

export const MISSING = 'Scheduled task not found';

async function requireTask(ownerId: string, taskId: number) {
  return found(await findTask(ownerId, taskId), MISSING);
}

export const scheduleList = handRouted({
  effect: 'read',
  name: 'schedule_list',
  input: z.object({}),
  run: async ({ ownerId }) => {
    const tasks = await listTasks(ownerId);

    return { count: tasks.length, tasks };
  },
  say: ({ tasks }) => tasks.map(line).join('\n') || 'No scheduled tasks.',
  chats: { unasked: 'It only reads' },
  agents: { asks: false },
  commands: [{ name: 'schedule_list' }],
});

async function planned(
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

export const scheduleCreate = operation({
  effect: 'change',
  name: 'schedule_create',
  input: creation,
  run: async (by, input) => ({
    task: await createTask(by, await planned(by.ownerId, input)),
  }),
  say: ({ task }) => `Scheduled ${line(task)}.`,
  chats: {
    input: scheduleFields,
    before: async ({ ownerId }, input) => {
      const task = await planned(ownerId, input);

      return {
        approval: {
          request: {
            action: `Schedule “${task.title}”`,
            summary: createdSummary(task),
          },
          when: 'always',
        },
        given: task,
      };
    },
    declined: 'The user declined to schedule this task.',
    note: 'The user must approve it first.',
  },
  agents: {
    about: mcpDescriptions.scheduleCreate,
    asks: 'Ask the user first.',
    limit: 'agentMessages',
    // Without a description of its own, a task says when it really runs.
    only: ['cron', 'prompt', 'quiet', 'timezone', 'title'],
  },
  route: {
    fields: {
      cron: creation.shape.cron.describe(
        'When to do it: a date and time like 2027-01-31T09:00, or a cron expression like "0 9 * * *" to repeat it'
      ),
      prompt: creation.shape.prompt.describe('What to ask Lab each time'),
    },
    method: 'post',
    path: '/',
    returns: oneTask,
    status: 201,
    summary: 'Schedule a task',
  },
  commands: [
    {
      about: 'Schedule something for Lab to do',
      name: 'schedule_create',
      show: ({ task }) =>
        `Scheduled ${task.title} as task ${task.id}. Next run: ${nextTime(task)}`,
      takes: { title: 'title', cron: 'when', prompt: 'prompt' },
    },
  ],
});

export const scheduleUpdate = operation({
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
  chats: {
    before: async ({ ownerId }, { id: taskId, ...change }) => {
      const { enabled, title: _, ...sensitive } = change;

      if (
        enabled !== true &&
        Object.values(sensitive).every((value) => value === undefined)
      ) {
        return {};
      }

      const task = await requireTask(ownerId, taskId);

      const edit = checkEdit(task, change);

      if (edit.kind === 'invalid') {
        throw new HTTPException(400, { message: edit.message });
      }

      return {
        approval: {
          request: {
            action:
              enabled === true
                ? `Resume the “${task.title}” scheduled task`
                : `Change the “${task.title}” scheduled task`,
            summary: changedSummary(change, edit.next),
          },
          when: 'always',
        },
      };
    },
    declined: 'The user declined to change this task.',
    note: 'The user approves it first, unless you only pause or rename it.',
  },
  agents: {
    about: mcpDescriptions.scheduleUpdate,
    asks: 'Ask the user before you resume one.',
    only: ['enabled', 'id', 'quiet', 'title'],
  },
  route: {
    fields: { id: taskNumber },
    hidden: ['description'],
    method: 'patch',
    path: '/:id',
    returns: oneTask,
    summary: 'Change a scheduled task',
  },
  commands: [
    {
      about: 'Pause a scheduled task',
      name: 'schedule_pause',
      set: { enabled: false },
      show: ({ task }) => `Paused ${task.title}`,
      takes,
    },
    {
      about: 'Rename a scheduled task',
      name: 'schedule_rename',
      show: ({ task }) => `Renamed task ${task.id} to ${task.title}`,
      takes: { ...takes, title: 'title' },
    },
    {
      about: 'Resume a paused task',
      name: 'schedule_resume',
      set: { enabled: true },
      show: ({ task }) => `Resumed ${task.title}`,
      takes,
    },
  ],
});

export const scheduleRun = operation({
  effect: 'change',
  name: 'schedule_run',
  input: z.object({ id }),
  run: async ({ key, ownerId }, { id: taskId }) => ({
    task: found(await runNow(ownerId, taskId, key), MISSING),
  }),
  say: ({ task }) => `Started ${line(task)}.`,
  chats: {
    before: async ({ ownerId }, { id: taskId }) => {
      const task = await requireTask(ownerId, taskId);

      return {
        approval: {
          request: {
            action: `Run the “${task.title}” scheduled task now`,
            summary: [task.prompt],
          },
          when: 'always',
        },
      };
    },
    declined: 'The user declined to run this task now.',
    note: 'The user approves it first.',
  },
  agents: { asks: 'Ask the user first.', limit: 'agentMessages' },
  route: {
    fields: { id: taskNumber },
    limit: 'messages',
    method: 'post',
    path: '/:id/run',
    returns: oneTask,
    summary: 'Run a scheduled task now',
  },
  commands: [
    {
      about: 'Run a scheduled task now',
      name: 'schedule_run',
      show: ({ task }) => `Started ${task.title}`,
      takes,
    },
  ],
});

export const scheduleDelete = operation({
  effect: 'remove',
  name: 'schedule_delete',
  input: z.object({ id }),
  run: async ({ ownerId }, { id: taskId }) => ({
    task: found(await deleteTask(ownerId, taskId), MISSING),
  }),
  say: ({ task }) => `Deleted ${line(task)}.`,
  chats: {
    before: async ({ ownerId }, { id: taskId }) => {
      const task = await requireTask(ownerId, taskId);

      return {
        approval: {
          request: {
            action: `Delete the “${task.title}” scheduled task`,
            summary: [task.description, task.prompt],
          },
          when: 'outside',
        },
        done: { task },
      };
    },
    declined: 'The user declined to delete this task.',
    note: 'The user approves it first when this chat has read outside content.',
  },
  agents: { asks: 'Ask the user first.' },
  route: {
    fields: { id: taskNumber },
    method: 'delete',
    path: '/:id',
    returns: z.undefined(),
    summary: 'Delete a scheduled task',
  },
  commands: [
    {
      about: 'Delete a scheduled task',
      asks: 'This can’t be undone. To stop it for a while, pause it instead.',
      name: 'schedule_delete',
      show: () => 'Deleted the task',
      takes,
    },
  ],
});
