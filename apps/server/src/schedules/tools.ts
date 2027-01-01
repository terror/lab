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
  text,
  templates,
} from '@lab/harness';
import { UNCHANGED_TOOL } from '@lab/protocol/schemas';
import { cut } from '@lab/protocol/text';

import { agentTool, chatTool } from '../actions/agent-tool';
import { flushProjections } from '../chats/projections';
import { requireOwner } from '../core/records';
import { dayFormat, userTimezone } from '../core/timezone';
import { flushHistory } from '../history/pipeline';
import { referencesChats } from '../history/tools';
import { listRuns, noteRun, quietRun } from '../transcript/runs';
import {
  MISSING,
  scheduleCreate,
  scheduleDelete,
  scheduleList,
  scheduleRun,
  scheduleUpdate,
} from './actions';
import { runTasks, shortenRuns } from './earlier-runs';
import { findTask } from './service';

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
    chatTool(scheduleCreate),
    chatTool(scheduleDelete),
    agentTool(scheduleList),
    chatTool(scheduleRun),
    scheduleRuns,
    scheduleUnchanged,
    chatTool(scheduleUpdate),
  ],
});
