import { userDocs } from '@lab/harness';
import { runEndingTitles } from '@lab/protocol/alerts';
import { TIMEZONE_LENGTH } from '@lab/protocol/lengths';
import { cut } from '@lab/protocol/text';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { routed } from '../actions/route';
import { running } from '../chats/activity';
import { flushProjections } from '../chats/projections';
import { toConversationId } from '../core/ids';
import { changeUserDoc } from '../core/user-docs';
import { flushHistory } from '../history/pipeline';
import { commands } from '../http/command';
import { found } from '../http/found';
import { table } from '../http/table';
import { validator } from '../http/validator';
import { isEnding, latestReports, listRuns } from '../transcript/runs';
import {
  MISSING,
  scheduleCreate,
  scheduleDelete,
  scheduleRun,
  scheduleUpdate,
  takes,
  taskNumber,
} from './actions';
import { savedTask } from './answers';
import {
  findTask,
  knownTimezone,
  listTasks,
  taskChats,
  taskFailure,
} from './service';
import { moment, nextTime } from './words';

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

const idParam = validator('param', z.object({ id: taskNumber }));

const listed = savedTask.extend({
  failure: z.enum(Object.keys(runEndingTitles)).nullable(),
  latestEntryId: z.number().nullable(),
  running: z.boolean(),
  trashedChatId: z.number().nullable(),
  unread: z.boolean(),
});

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
  .put('/timezone', timezone, async (c) => {
    await changeUserDoc(userDocs.profile, c.get('user').id, (doc) => {
      doc.timezone = c.req.valid('json').timezone;
    });

    return c.body(null, 204);
  })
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
  .route('/', routed(scheduleCreate))
  .route('/', routed(scheduleDelete))
  .route('/', routed(scheduleRun))
  .route('/', routed(scheduleUpdate));

export default schedules;
