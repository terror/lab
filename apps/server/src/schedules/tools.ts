import type { Message } from '@earendil-works/pi-ai';
import {
  GenerationTask,
  LiveDoc,
  defineExtension,
  hook,
  section,
} from '@earendil-works/pi-durable';
import {
  int,
  obj,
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
} from '@lab/harness';
import type { ComputerPlace } from '@lab/protocol/details';
import { onceAt, scheduleWords } from '@lab/protocol/schedules';
import { UNCHANGED_TOOL } from '@lab/protocol/schemas';
import { cut } from '@lab/protocol/text';
import { HTTPException } from 'hono/http-exception';

import { agentTool, toolInput } from '../actions/agent-tool';
import { flushProjections } from '../chats/projections';
import { requireOwner } from '../core/records';
import { dayFormat, userTimezone } from '../core/timezone';
import { flushHistory } from '../history/pipeline';
import { referencesChats } from '../history/tools';
import { listRuns, noteRun, quietRun } from '../transcript/runs';
import {
  MISSING,
  line,
  requireTask,
  scheduleDelete,
  scheduleFields,
  scheduleList,
  scheduleRun,
  scheduleUpdate,
} from './actions';
import { runTasks, shortenRuns } from './earlier-runs';
import { UNDESCRIBED, createTask, cronError, findTask } from './service';

const computerWords: Record<ComputerPlace, string> = {
  cloud: 'Runs on Lab’s computer',
  mac: 'Runs on your Mac, while the Lab app is open on it',
};

const quietWords = 'Tells you only when something changes';

function tells(changed: boolean) {
  return changed ? quietWords : 'Tells you about every run';
}

const scheduleCreate = waitingTool({
  name: 'schedule_create',
  parameters: toolInput(scheduleFields),
  execute: async (args, api, context) => {
    const zone =
      args.timezone ?? (await userTimezone(api.conversationId, api, context));

    const invalid = cronError(args.cron, zone);

    if (invalid) {
      return failure(invalid);
    }

    const words = scheduleWords(args.cron, zone);

    const task = {
      ...args,
      description: (onceAt(args.cron) && words) ?? args.description,
      timezone: zone,
    };

    return whenApproved(
      requestApproval(api, context, {
        action: `Schedule “${args.title}”`,
        summary: [
          words ?? `${args.description} (${args.cron}, ${zone})`,
          ...(args.quiet ? [quietWords] : []),
          ...(args.computer === 'mac' ? [computerWords.mac] : []),
          args.prompt,
        ],
      }),
      'The user declined to schedule this task.',
      async () => {
        const created = await once(api, 'task', context, () =>
          createTask(api.conversationId, task)
        );

        return {
          details: { task: created },
          output: text(`Scheduled ${line(created)}.`),
        };
      }
    );
  },
});

const RUN_LENGTH = 400;

function clipped(said: string) {
  return said.length > RUN_LENGTH ? `${cut(said, RUN_LENGTH)}…` : said;
}

const scheduleRuns = readTool({
  name: 'schedule_runs',
  parameters: obj({
    before: opt(
      int({
        description: 'Only runs before this run id, to read further back.',
        minimum: 1,
      })
    ),
    id: int({ description: 'The scheduled task id.', minimum: 1 }),
  }),
  execute: async ({ before, id: taskId }, api, context) => {
    const task = await findTask(await requireOwner(api.conversationId), taskId);

    if (!task) {
      return failure(MISSING);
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

const changing = agentTool(scheduleUpdate, {
  before: async ({ ownerId }, { id, ...change }) => {
    const { enabled, title: name, ...sensitive } = change;

    if (
      enabled !== true &&
      Object.values(sensitive).every((value) => value === undefined)
    ) {
      return {};
    }

    const task = await requireTask(ownerId, id);

    const [nextCron, nextZone] = [
      change.cron ?? task.cron,
      change.timezone ?? task.timezone,
    ];

    const invalid = cronError(nextCron, nextZone);

    const words = invalid ? undefined : scheduleWords(nextCron, nextZone);

    const retimed = nextCron !== task.cron || nextZone !== task.timezone;

    if (invalid ?? (retimed && !words && change.description === undefined)) {
      throw new HTTPException(400, { message: invalid ?? UNDESCRIBED });
    }

    return {
      approval: {
        request: {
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
        },
        when: 'always',
      },
    };
  },
  declined: 'The user declined to change this task.',
  note: 'The user approves it first, unless you only pause or rename it.',
});

const deleting = agentTool(scheduleDelete, {
  before: async ({ ownerId }, { id }) => {
    const task = await requireTask(ownerId, id);

    return {
      done: { task },
      approval: {
        request: {
          action: `Delete the “${task.title}” scheduled task`,
          summary: [task.description, task.prompt],
        },
        when: 'outside',
      },
    };
  },
  declined: 'The user declined to delete this task.',
  note: 'The user approves it first when this chat has read outside content.',
});

const running = agentTool(scheduleRun, {
  before: async ({ ownerId }, { id }) => {
    const task = await requireTask(ownerId, id);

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
});

const scheduleUnchanged = labTool({
  name: UNCHANGED_TOOL,
  callers: ['model'],
  replay: 'safe',
  trims: ['note'],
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

        const tasks = await runTasks(api.conversationId);

        return {
          messages: shortenRuns(messages, tasks).map((message) =>
            withTime(message, format)
          ),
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
    deleting,
    agentTool(scheduleList),
    running,
    scheduleRuns,
    scheduleUnchanged,
    changing,
  ],
});
