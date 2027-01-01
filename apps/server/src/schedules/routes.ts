import { userDocs } from '@lab/harness';
import { runEndingTitles } from '@lab/protocol/alerts';
import { TIMEZONE_LENGTH } from '@lab/protocol/lengths';
import { cut } from '@lab/protocol/text';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { byPerson } from '../actions/action';
import { running } from '../chats/activity';
import { flushProjections } from '../chats/projections';
import { toConversationId } from '../core/ids';
import { changeUserDoc } from '../core/user-docs';
import { flushHistory } from '../history/pipeline';
import { commands } from '../http/command';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { table } from '../http/table';
import { positiveId, validator } from '../http/validator';
import { isEnding, latestReports, listRuns } from '../transcript/runs';
import {
  MISSING,
  scheduleCreate,
  scheduleDelete,
  scheduleRun,
  scheduleUpdate,
} from './actions';
import { savedTask } from './answers';
import {
  findTask,
  knownTimezone,
  listTasks,
  taskChats,
  taskFailure,
} from './service';

const change = validator(
  'json',
  scheduleUpdate.input.omit({ description: true, id: true })
);

const { cron, prompt } = scheduleCreate.input.shape;

const creation = validator(
  'json',
  scheduleCreate.input.extend({
    cron: cron.describe(
      'When to do it: a date and time like 2027-01-31T09:00, or a cron expression like "0 9 * * *" to repeat it'
    ),
    prompt: prompt.describe('What to ask Lab each time'),
  })
);

const page = validator(
  'query',
  z.object({ before: z.coerce.number().int().positive().optional() })
);

const timezone = validator(
  'json',
  z.object({
    timezone: z
      .string()
      .min(1)
      .max(TIMEZONE_LENGTH)
      .refine(knownTimezone, 'Unknown timezone'),
  })
);

const idParam = validator(
  'param',
  z.object({
    id: positiveId.describe('Number of the task, from `lab schedules`'),
  })
);

const takes = { id: 'task' };

const listed = savedTask.extend({
  failure: z.enum(Object.keys(runEndingTitles)).nullable(),
  latestEntryId: z.number().nullable(),
  running: z.boolean(),
  trashedChatId: z.number().nullable(),
  unread: z.boolean(),
});

const oneTask = z.object({ task: savedTask });

const taskList = commands(
  'See your scheduled tasks',
  z.object({ tasks: z.array(listed) }),
  {
    about: 'See your scheduled tasks',
    name: 'schedule_list',
    show: ({ tasks }) =>
      table(
        ['Task', 'Title', 'When', 'Next'],
        tasks.map((task) => [
          String(task.id),
          task.title,
          task.description,
          nextTime(task),
        ]),
        'No scheduled tasks yet'
      ),
  }
);

const taskCreation = commands('Schedule a task', oneTask, {
  about: 'Schedule something for Lab to do',
  name: 'schedule_create',
  show: ({ task }) =>
    `Scheduled ${task.title} as task ${task.id}. Next run: ${nextTime(task)}`,
  takes: { title: 'title', cron: 'when', prompt: 'prompt' },
});

const taskChange = commands(
  'Change a scheduled task',
  oneTask,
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
  }
);

const taskRun = commands('Run a scheduled task now', oneTask, {
  about: 'Run a scheduled task now',
  name: 'schedule_run',
  show: ({ task }) => `Started ${task.title}`,
  takes,
});

const RESULT_LENGTH = 100;

const runWords = {
  done: 'Done',
  failed: 'Failed',
  quiet: 'Nothing new',
  running: 'Running',
  skipped: 'Skipped',
};

const taskRuns = commands(
  'See past runs of a scheduled task',
  z.object({
    lastRunAt: z.string().nullable(),
    next: z.number().nullable(),
    runs: z.array(
      z.object({
        entryId: z.number().nullable(),
        id: z.number(),
        quiet: z.boolean(),
        startedAt: z.string(),
        status: z.enum(['done', 'failed', 'quiet', 'running', 'skipped']),
        text: z.string().nullable(),
        unread: z.boolean(),
      })
    ),
    timezone: z.string(),
  }),
  {
    about: 'See what a scheduled task did lately',
    name: 'schedule_runs',
    show: ({ lastRunAt, runs, timezone: timeZone }) =>
      table(
        ['When', 'Result', ''],
        runs.map(({ startedAt, status, text }) => [
          moment(startedAt, timeZone),
          runWords[status],
          cut(
            status === 'failed' && isEnding(text)
              ? runEndingTitles[text]
              : (text ?? ''),
            RESULT_LENGTH
          ),
        ]),
        lastRunAt === null ? 'It hasn’t run yet' : 'Earlier runs weren’t kept'
      ),
    takes,
  }
);

const taskDeletion = commands('Delete a scheduled task', z.undefined(), {
  about: 'Delete a scheduled task',
  asks: 'This can’t be undone. To stop it for a while, pause it instead.',
  name: 'schedule_delete',
  show: () => 'Deleted the task',
  takes,
});

function moment(time: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  })
    .format(new Date(time))
    .replace('\u202f', ' ');
}

function nextTime({
  enabled,
  lastRunAt,
  nextRunAt,
  timezone: timeZone,
}: z.infer<typeof savedTask>) {
  if (nextRunAt === null) {
    const passed = lastRunAt === null ? 'Missed' : 'Done';

    return enabled ? passed : 'Paused';
  }

  return moment(nextRunAt, timeZone);
}

const schedules = new Hono()
  .use(requireUser)
  .get('/', taskList, async (c) => {
    const ownerId = c.get('user').id;

    await flushProjections();

    const [tasks, busy, chats, latest] = await Promise.all([
      listTasks(ownerId),
      running(),
      taskChats(ownerId),
      latestReports(ownerId),
    ]);

    return c.json({
      tasks: await Promise.all(
        tasks.map(async (task) => {
          const active =
            task.conversationId !== null &&
            busy.has(toConversationId(task.conversationId));

          const chat = chats.get(task.id);

          return {
            ...task,
            failure: active ? null : await taskFailure(task),
            latestEntryId: latest.get(task.id) ?? null,
            running: active,
            trashedChatId: chat?.deletedAt ? chat.id : null,
            unread: chat?.unread === true && !chat.deletedAt && !active,
          };
        })
      ),
    });
  })
  .post('/', taskCreation, creation, async (c) =>
    c.json(
      await scheduleCreate.run(byPerson(c.get('user').id), c.req.valid('json')),
      201
    )
  )
  .put('/timezone', timezone, async (c) => {
    await changeUserDoc(userDocs.profile, c.get('user').id, (doc) => {
      doc.timezone = c.req.valid('json').timezone;
    });

    return c.body(null, 204);
  })
  .patch('/:id', taskChange, idParam, change, async (c) =>
    c.json(
      await scheduleUpdate.run(byPerson(c.get('user').id), {
        ...c.req.valid('json'),
        ...c.req.valid('param'),
      })
    )
  )
  .get('/:id/runs', taskRuns, idParam, page, async (c) => {
    const { id } = c.req.valid('param');

    await Promise.all([flushProjections(), flushHistory()]);

    const task = found(await findTask(c.get('user').id, id), MISSING);

    return c.json({
      ...(await listRuns(task.id, c.req.valid('query').before)),
      lastRunAt: task.lastRunAt,
      timezone: task.timezone,
    });
  })
  .post('/:id/run', taskRun, rateLimit('messages'), idParam, async (c) =>
    c.json(
      await scheduleRun.run(byPerson(c.get('user').id), c.req.valid('param'))
    )
  )
  .delete('/:id', taskDeletion, idParam, async (c) => {
    await scheduleDelete.run(byPerson(c.get('user').id), c.req.valid('param'));

    return c.body(null, 204);
  });

export default schedules;
