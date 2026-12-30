import type { Message } from '@earendil-works/pi-ai';
import {
  GenerationTask,
  LiveDoc,
  defineExtension,
  hook,
  section,
} from '@earendil-works/pi-durable';
import {
  bool,
  int,
  obj,
  oneOf,
  opt,
  str,
  failure,
  labTool,
  readTool,
  listing,
  once,
  requestApproval,
  text,
  waitingTool,
  whenApproved,
  templates,
  descriptions,
} from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import {
  type ComputerPlace,
  type ScheduledTask,
  computerPlaces,
} from '@lab/protocol/details';
import {
  SCHEDULE_CRON_LENGTH,
  SCHEDULE_PROMPT_LENGTH,
  SCHEDULE_TITLE_LENGTH,
  TIMEZONE_LENGTH,
} from '@lab/protocol/lengths';
import { scheduleWords } from '@lab/protocol/schedules';
import { UNCHANGED_TOOL } from '@lab/protocol/schemas';
import { HTTPException } from 'hono/http-exception';

import { flushHistory } from '../chats/history';
import { referencesChats } from '../chats/history-tools';
import { flushProjections } from '../chats/projections';
import { requireOwner } from '../core/records';
import { dayFormat, userTimezone } from '../core/timezone';
import { approve } from '../transcript/outside';
import { listRuns, noteRun, quietRun } from './runs';
import { runNow } from './scheduler';
import {
  type ScheduleChange,
  type ScheduleInput,
  type ScheduleUpdate,
  UNDESCRIBED,
  createTask,
  cronError,
  deleteTask,
  findTask,
  listTasks,
  updateTask,
} from './service';

function line(task: ScheduledTask) {
  const state = task.enabled
    ? `next run ${task.nextRunAt ?? 'not scheduled'}`
    : 'paused';

  const facts = [
    task.cron,
    task.timezone,
    state,
    ...(task.quiet ? ['tells the user only about changes'] : []),
    ...(task.computer === 'mac' ? ["runs on the user's Mac"] : []),
  ];

  return `[${task.id}] ${task.title}: ${task.description} (${facts.join(', ')})`;
}

const computer = oneOf(computerPlaces, {
  description:
    "The computer its runs use: cloud, or mac for the user's own Mac. Leave it out to use the cloud, which is always on. Pass mac only when the user wants that, because runs then need the Lab app open on it.",
});

const computerWords: Record<ComputerPlace, string> = {
  cloud: 'Runs in the cloud',
  mac: 'Runs on your Mac, while the Lab app is open on it',
};

const cron = str({
  description:
    'A five-field cron expression (minute hour day month weekday) for when the task runs.',
  maxLength: SCHEDULE_CRON_LENGTH,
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
  maxLength: SCHEDULE_PROMPT_LENGTH,
  minLength: 1,
});

const quiet = bool({
  description:
    'True tells the user only when a run finds something new or different. Use it when they ask to be told if something changes or happens, such as a price drop. Leave it out for briefs, summaries and reminders, which they want every time.',
});

const quietWords = 'Tells you only when something changes';

const title = str({
  description: 'A short name for the task.',
  maxLength: SCHEDULE_TITLE_LENGTH,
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
  description: descriptions.scheduleCreate,
  parameters: obj({
    computer: opt(computer),
    cron,
    description,
    prompt,
    quiet: opt(quiet),
    timezone: opt(timezone),
    title,
  } satisfies Record<keyof ScheduleInput, unknown>),
  execute: async (args, api, context) => {
    const zone =
      args.timezone ?? (await userTimezone(api.conversationId, api, context));

    const invalid = cronError(args.cron, zone);

    if (invalid) {
      return failure(invalid);
    }

    return whenApproved(
      requestApproval(api, context, {
        action: `Schedule “${args.title}”`,
        summary: [
          scheduleWords(args.cron, zone) ??
            `${args.description} (${args.cron}, ${zone})`,
          ...(args.quiet ? [quietWords] : []),
          ...(args.computer === 'mac' ? [computerWords.mac] : []),
          args.prompt,
        ],
      }),
      'The user declined to schedule this task.',
      async () => {
        const task = await once(api, 'task', context, () =>
          createTask(api.conversationId, { ...args, timezone: zone })
        );

        return {
          details: { task },
          output: text(`Scheduled ${line(task)}.`),
        };
      }
    );
  },
});

const scheduleList = readTool({
  name: 'schedule_list',
  description: descriptions.scheduleList,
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

const RUN_LENGTH = 400;

function clipped(said: string) {
  return said.length > RUN_LENGTH ? `${said.slice(0, RUN_LENGTH)}…` : said;
}

const scheduleRuns = readTool({
  name: 'schedule_runs',
  description: descriptions.scheduleRuns,
  parameters: obj({
    before: opt(
      int({
        description: 'Only runs before this run id, to read further back.',
        minimum: 1,
      })
    ),
    id,
  }),
  execute: async ({ before, id: taskId }, api, context) => {
    const task = await findTask(await requireOwner(api.conversationId), taskId);

    if (!task) {
      return failure(missing);
    }

    await Promise.all([flushProjections(), flushHistory()]);

    const { next, runs } = await listRuns(task.id, before);

    const quotes = await referencesChats(api, context);

    const day = dayFormat(await userTimezone(api.conversationId, api, context));

    const notes = [
      next === null ? undefined : `Pass before ${next} for older runs.`,
      quotes
        ? undefined
        : 'Answers are left out because referencing other chats is turned off in Settings → Memory.',
    ].filter(Boolean);

    return {
      details: {
        count: runs.length,
        runs: runs.map(({ startedAt, status }) => ({ startedAt, status })),
        title: task.title,
      },
      output: listing(runs, {
        empty: 'This task has not run yet.',
        line: ({ id: run, startedAt, status, text: said }) => {
          const shown =
            quotes || status === 'failed' || status === 'skipped' ? said : null;

          const facts = `[${run}] ${day.format(new Date(startedAt))}, ${status}`;

          return shown ? `${facts}: ${clipped(shown)}` : facts;
        },
        note: notes.length > 0 ? notes.join(' ') : undefined,
      }),
    };
  },
});

const scheduleUpdate = waitingTool({
  name: 'schedule_update',
  description: descriptions.scheduleUpdate,
  parameters: obj({
    computer: opt(computer),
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
  } satisfies Record<keyof ScheduleChange | 'id', unknown>),
  execute: async ({ id: taskId, ...change }, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const { enabled, title: name, ...sensitive } = change;

    if (
      enabled !== true &&
      Object.values(sensitive).every((value) => value === undefined)
    ) {
      return updateResult(await updateTask(ownerId, taskId, change));
    }

    const task = await findTask(ownerId, taskId);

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
      return failure(UNDESCRIBED);
    }

    return whenApproved(
      requestApproval(api, context, {
        action:
          enabled === true
            ? `Resume the “${task.title}” scheduled task`
            : `Change the “${task.title}” scheduled task`,
        summary: [
          name === undefined ? '' : `Name: ${name}`,
          change.description === undefined
            ? ''
            : `Description: ${change.description}`,
          change.cron === undefined && change.timezone === undefined
            ? ''
            : `Schedule: ${words ?? `${nextCron}, ${nextZone}`}`,
          change.quiet === undefined ? '' : tells(change.quiet),
          change.computer ? computerWords[change.computer] : '',
          change.prompt === undefined ? '' : `Prompt: ${change.prompt}`,
        ].filter(Boolean),
      }),
      'The user declined to change this task.',
      async () =>
        updateResult(
          await once(api, 'updated', context, () =>
            updateTask(ownerId, taskId, change)
          )
        )
    );
  },
});

const scheduleDelete = waitingTool({
  name: 'schedule_delete',
  description: descriptions.scheduleDelete,
  parameters: obj({ id }),
  execute: async (args, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const task = await once(
      api,
      'task',
      context,
      async () => (await findTask(ownerId, args.id)) ?? null
    );

    if (!task) {
      return failure(missing);
    }

    return whenApproved(
      approve(api, context, {
        action: `Delete the “${task.title}” scheduled task`,
        summary: [task.description, task.prompt],
      }),
      'The user declined to delete this task.',
      async () => {
        await deleteTask(ownerId, task.id);

        return {
          details: { task },
          output: text(`Deleted ${line(task)}.`),
        };
      }
    );
  },
});

async function start(ownerId: string, taskId: number, key: string) {
  try {
    const task = await runNow(ownerId, taskId, key);

    return task
      ? { details: { task }, output: text(`Started ${line(task)}.`) }
      : failure(missing);
  } catch (error) {
    if (error instanceof HTTPException) {
      return failure(error.message);
    }

    throw error;
  }
}

const scheduleRun = waitingTool({
  name: 'schedule_run',
  description: descriptions.scheduleRun,
  parameters: obj({ id }),
  execute: async (args, api, context) => {
    const ownerId = await requireOwner(api.conversationId);

    const task = await findTask(ownerId, args.id);

    if (!task) {
      return failure(missing);
    }

    const key = await once(api, 'key', context, async () =>
      crypto.randomUUID()
    );

    return whenApproved(
      requestApproval(api, context, {
        action: `Run the “${task.title}” scheduled task now`,
        summary: [task.prompt],
      }),
      'The user declined to run this task now.',
      () => start(ownerId, task.id, key)
    );
  },
});

const scheduleUnchanged = labTool({
  name: UNCHANGED_TOOL,
  callers: ['model'],
  replay: 'safe',
  trims: ['note'],
  description: descriptions.scheduleUnchanged,
  parameters: obj({
    note: str({
      description: 'What you found, in a few words, like "Still £112".',
      maxLength: 200,
      minLength: 1,
    }),
  }),
  execute: async ({ note }, api, context) => {
    const run = await quietRun(api.conversationId);

    if (!run) {
      return failure('This message needs an answer. Reply to the user.');
    }

    const live = await api.snapshot(LiveDoc, api.conversationId, context);

    if (live?.tools?.some(({ name }) => name !== UNCHANGED_TOOL)) {
      return failure(
        'Call this on its own, once you know that nothing changed.'
      );
    }

    await noteRun(run.id, note);

    return {
      control: { terminate: true },
      details: { note },
      output: text('Ended quietly.'),
    };
  },
});

function withTime(message: Message, format: Intl.DateTimeFormat): Message {
  if (message.role !== 'user') {
    return message;
  }

  const sent = `<sent>${format.format(message.timestamp)}</sent>`;

  const { content } = message;

  return {
    ...message,
    content:
      typeof content === 'string'
        ? `${sent}\n${content}`
        : [{ text: sent, type: 'text' }, ...content],
  };
}

export const schedule = defineExtension({
  name: 'lab.schedule',
  hooks: [
    hook(GenerationTask, {
      beforeRequest: async ({ messages }, api, context) => {
        const format = new Intl.DateTimeFormat('en-US', {
          dateStyle: 'full',
          timeStyle: 'short',
          timeZone: await userTimezone(api.conversationId, api, context),
        });

        return {
          messages: messages.map((message) => withTime(message, format)),
        };
      },
    }),
  ],
  sections: [
    section('schedule', async ({ conversationId, read }, context) =>
      templates.schedule({
        quiet: Boolean(await quietRun(conversationId)),
        zone: await userTimezone(conversationId, read, context),
      })
    ),
  ],
  tools: [
    scheduleCreate,
    scheduleDelete,
    scheduleList,
    scheduleRun,
    scheduleRuns,
    scheduleUnchanged,
    scheduleUpdate,
  ],
});
