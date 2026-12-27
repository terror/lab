import { defineExtension, section } from '@earendil-works/pi-durable';
import {
  bool,
  int,
  obj,
  opt,
  str,
  type ScheduledTask,
  failure,
  labTool,
  readTool,
  listing,
  once,
  requestApproval,
  text,
  waitingTool,
} from '@lab/harness';

import { assertNever } from '../assert';
import { latestMessage } from '../chats/message-entry';
import { harness } from '../core/harness';
import { requireOwner } from '../core/records';
import { userTimezone } from '../core/timezone';
import { TIMEZONE_LENGTH } from '../lengths';
import { approve } from '../memory/outside';
import { UNCHANGED_TOOL } from '../schemas';
import { noteRun, quietRun } from './runs';
import {
  type ScheduleUpdate,
  createTask,
  cronError,
  deleteTask,
  listTasks,
  updateTask,
} from './service';
import { scheduleWords } from './words';

function line(task: ScheduledTask) {
  const state = task.enabled
    ? `next run ${task.nextRunAt ?? 'not scheduled'}`
    : 'paused';

  const facts = [
    task.cron,
    task.timezone,
    state,
    ...(task.quiet ? ['tells the user only about changes'] : []),
  ];

  return `[${task.id}] ${task.title}: ${task.description} (${facts.join(', ')})`;
}

const cron = str({
  description:
    'A five-field cron expression (minute hour day month weekday) for when the task runs.',
  maxLength: 100,
  minLength: 9,
});

const description = str({
  description:
    'A short human description of the schedule, like "Every weekday at 9am".',
  maxLength: 100,
  minLength: 1,
});

const prompt = str({
  description:
    'The message Lab sends itself each time the task runs. Write it as a complete request.',
  maxLength: 4_000,
  minLength: 1,
});

const quiet = bool({
  description:
    'True tells the user only when a run finds something new or different. Use it when they ask to be told if something changes or happens, such as a price drop. Leave it out for briefs, summaries and reminders, which they want every time.',
});

const quietWords = 'Tells you only when something changes';

const title = str({
  description: 'A short name for the task.',
  maxLength: 80,
  minLength: 1,
});

const timezone = str({
  description: "An IANA timezone. Defaults to the user's timezone.",
  maxLength: TIMEZONE_LENGTH,
  minLength: 1,
});

const id = int({ description: 'The scheduled task id.', minimum: 1 });

function tells(changed: boolean) {
  return changed ? quietWords : 'Tells you about every run';
}

const missing = 'No scheduled task has that id.';

function updateResult(result: ScheduleUpdate) {
  switch (result.kind) {
    case 'invalid':
      return failure(result.message);
    case 'missing':
      return failure(missing);
    case 'updated':
      return {
        details: { task: result.task },
        output: text(`Updated ${line(result.task)}.`),
      };
    default:
      return assertNever(result);
  }
}

const scheduleCreate = waitingTool({
  name: 'schedule_create',
  description:
    'Schedule a task that runs a prompt on a recurring schedule in this chat. The user must approve it first.',
  parameters: obj({
    cron,
    description,
    prompt,
    quiet: opt(quiet),
    timezone: opt(timezone),
    title,
  }),
  execute: async (args, api, context) => {
    const zone =
      args.timezone ?? (await userTimezone(api.conversationId, api, context));

    const invalid = cronError(args.cron, zone);

    if (invalid) {
      return failure(invalid);
    }

    const { approval, approved } = await requestApproval(api, context, {
      action: `Schedule “${args.title}”`,
      summary: [
        scheduleWords(args.cron, zone) ??
          `${args.description} (${args.cron}, ${zone})`,
        ...(args.quiet ? [quietWords] : []),
        args.prompt,
      ],
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to schedule this task.'),
      };
    }

    const task = await once(api, 'task', context, () =>
      createTask(api.conversationId, { ...args, timezone: zone })
    );

    return {
      details: { approval, task },
      output: text(`Scheduled ${line(task)}.`),
    };
  },
});

const scheduleList = readTool({
  name: 'schedule_list',
  description: "List the user's scheduled tasks.",
  parameters: obj({}),
  execute: async (_args, api) => {
    const tasks = await listTasks(await requireOwner(api.conversationId));

    return {
      details: { count: tasks.length, tasks },
      output: listing(tasks, {
        empty: 'No scheduled tasks.',
        line,
      }),
    };
  },
});

const scheduleUpdate = waitingTool({
  name: 'schedule_update',
  description:
    "Change a scheduled task's title, prompt, schedule, or when it tells the user, or pause and resume it. Only the fields you pass change.",
  parameters: obj({
    cron: opt(cron),
    description: opt(description),
    enabled: opt(
      bool({ description: 'False pauses the task, true resumes it.' })
    ),
    id,
    prompt: opt(prompt),
    quiet: opt(quiet),
    timezone: opt(timezone),
    title: opt(title),
  }),
  execute: async ({ id: taskId, ...change }, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const sensitive =
      change.prompt !== undefined ||
      change.cron !== undefined ||
      change.description !== undefined ||
      change.quiet !== undefined ||
      change.timezone !== undefined ||
      change.enabled === true;

    if (!sensitive) {
      return updateResult(await updateTask(ownerId, taskId, change));
    }

    const task = (await listTasks(ownerId)).find(
      (candidate) => candidate.id === taskId
    );

    if (!task) {
      return failure(missing);
    }

    const [nextCron, nextZone] = [
      change.cron ?? task.cron,
      change.timezone ?? task.timezone,
    ];

    const invalid = cronError(nextCron, nextZone);

    if (invalid) {
      return failure(invalid);
    }

    const words = scheduleWords(nextCron, nextZone);

    const retimed = nextCron !== task.cron || nextZone !== task.timezone;

    if (retimed && !words && change.description === undefined) {
      return failure('Pass a description of the new schedule too.');
    }

    const { approval, approved } = await requestApproval(api, context, {
      action:
        change.enabled === true
          ? `Resume the “${task.title}” scheduled task`
          : `Change the “${task.title}” scheduled task`,
      summary: [
        change.title === undefined ? '' : `Name: ${change.title}`,
        change.description === undefined
          ? ''
          : `Description: ${change.description}`,
        change.cron === undefined && change.timezone === undefined
          ? ''
          : `Schedule: ${words ?? `${nextCron}, ${nextZone}`}`,
        change.quiet === undefined ? '' : tells(change.quiet),
        change.prompt === undefined ? '' : `Prompt: ${change.prompt}`,
      ].filter(Boolean),
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to change this task.'),
      };
    }

    const result = await once(api, 'updated', context, () =>
      updateTask(
        ownerId,
        taskId,
        retimed ? { description: words, ...change } : change
      )
    );

    return {
      ...updateResult(result),
      details: {
        approval,
        ...(result.kind === 'updated' && { task: result.task }),
      },
    };
  },
});

const scheduleDelete = waitingTool({
  name: 'schedule_delete',
  description:
    'Delete a scheduled task. The user approves it first when this chat has read outside content.',
  parameters: obj({ id }),
  execute: async (args, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const task = await once(
      api,
      'task',
      context,
      async () =>
        (await listTasks(ownerId)).find(
          (candidate) => candidate.id === args.id
        ) ?? null
    );

    if (!task) {
      return failure(missing);
    }

    const { approval, approved } = await approve(api, context, {
      action: `Delete the “${task.title}” scheduled task`,
      summary: [task.description, task.prompt],
    });

    if (!approved) {
      return {
        details: { approval },
        output: text('The user declined to delete this task.'),
      };
    }

    await deleteTask(ownerId, task.id);

    return {
      details: { approval, task },
      output: text(`Deleted ${line(task)}.`),
    };
  },
});

const scheduleUnchanged = labTool({
  name: UNCHANGED_TOOL,
  callers: ['model'],
  replay: 'safe',
  trims: ['note'],
  description:
    'End a scheduled run that found nothing new, without telling the user. Call it only when your instructions say this run can end quietly.',
  parameters: obj({
    note: str({
      description: 'What you found, in a few words, like "Still £112".',
      maxLength: 200,
      minLength: 1,
    }),
  }),
  execute: async ({ note }, api) => {
    const run = await quietRun(api.conversationId);

    if (!run) {
      return failure('This message needs an answer. Reply to the user.');
    }

    await noteRun(run.id, note);

    return {
      control: { terminate: true },
      details: { note },
      output: text('Ended quietly.'),
    };
  },
});

const quietly =
  ' The latest message comes from a scheduled task, and the user wants to hear about it only when something is new or different. Compare what you find with the earlier runs in this chat. If nothing worth telling them changed, call schedule_unchanged with a short note and write nothing. If something did, or you could not check, answer as usual and start with what changed.';

export const schedule = defineExtension({
  name: 'lab.schedule',
  sections: [
    section('schedule', async ({ conversationId, read }, context) => {
      const zone = await userTimezone(conversationId, read, context);

      const conversation = await harness().conversation(
        conversationId,
        context
      );

      const message = conversation && (await latestMessage(conversation));

      const wrote = new Intl.DateTimeFormat('en-US', {
        dateStyle: 'full',
        timeStyle: 'short',
        timeZone: zone,
      }).format(message?.model?.[0]?.timestamp);

      const run = await quietRun(conversationId);

      return `The user's timezone is ${zone}, where it was ${wrote} when they last wrote. You can schedule recurring tasks with schedule_create (the user approves each one), and list, change, pause, or delete them with schedule_list, schedule_update, and schedule_delete.${run ? quietly : ''}`;
    }),
  ],
  tools: [
    scheduleCreate,
    scheduleDelete,
    scheduleList,
    scheduleUnchanged,
    scheduleUpdate,
  ],
});
