import { userDocs } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { computerPlaces } from '@lab/protocol/details';
import {
  SCHEDULE_CRON_LENGTH,
  SCHEDULE_PROMPT_LENGTH,
  SCHEDULE_TITLE_LENGTH,
  TIMEZONE_LENGTH,
} from '@lab/protocol/lengths';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { running } from '../chats/activity';
import { flushProjections } from '../chats/projections';
import { toConversationId } from '../core/ids';
import { changeUserDoc } from '../core/user-docs';
import { flushHistory } from '../history/pipeline';
import { commands } from '../http/command';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { table } from '../http/table';
import { plainText, positiveId, validator } from '../http/validator';
import { latestReports, listRuns } from '../transcript/runs';
import { runNow } from './scheduler';
import {
  type ScheduleChange,
  deleteTask,
  findTask,
  knownTimezone,
  listTasks,
  taskChats,
  taskFailure,
  updateTask,
} from './service';

const change = validator(
  'json',
  z.object({
    computer: z.enum(computerPlaces).optional(),
    cron: z.string().max(SCHEDULE_CRON_LENGTH).optional(),
    enabled: z.boolean().optional(),
    prompt: plainText.trim().min(1).max(SCHEDULE_PROMPT_LENGTH).optional(),
    quiet: z.boolean().optional(),
    timezone: z.string().min(1).max(TIMEZONE_LENGTH).optional(),
    title: plainText
      .trim()
      .min(1)
      .max(SCHEDULE_TITLE_LENGTH)
      .optional()
      .describe('What to call it'),
  } satisfies Record<Exclude<keyof ScheduleChange, 'description'>, z.ZodType>)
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

const MISSING = 'Scheduled task not found';

const idParam = validator(
  'param',
  z.object({
    id: positiveId.describe('Number of the task, from `lab schedules`'),
  })
);

const takes = { id: 'task' };

const shown = z.object({
  description: z.string(),
  id: z.number(),
  nextRunAt: z.string().nullable(),
  timezone: z.string(),
  title: z.string(),
});

const oneTask = z.object({ task: shown });

const taskList = commands(
  'See your scheduled tasks',
  z.object({ tasks: z.array(shown) }),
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

const taskDeletion = commands('Delete a scheduled task', z.undefined(), {
  about: 'Delete a scheduled task',
  asks: 'This can’t be undone. To stop it for a while, pause it instead.',
  name: 'schedule_delete',
  show: () => 'Deleted the task',
  takes,
});

function nextTime({ nextRunAt, timezone: timeZone }: z.infer<typeof shown>) {
  return nextRunAt === null
    ? 'Paused'
    : new Intl.DateTimeFormat('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone,
      })
        .format(new Date(nextRunAt))
        .replace('\u202f', ' ');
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
  .put('/timezone', timezone, async (c) => {
    await changeUserDoc(userDocs.profile, c.get('user').id, (doc) => {
      doc.timezone = c.req.valid('json').timezone;
    });

    return c.body(null, 204);
  })
  .patch('/:id', taskChange, idParam, change, async (c) => {
    const result = await updateTask(
      c.get('user').id,
      c.req.valid('param').id,
      c.req.valid('json')
    );

    switch (result.kind) {
      case 'invalid':
        throw new HTTPException(400, { message: result.message });
      case 'missing':
        throw new HTTPException(404, { message: MISSING });
      case 'updated':
        return c.json({ task: result.task });
      default:
        return assertNever(result);
    }
  })
  .get('/:id/runs', idParam, page, async (c) => {
    const { id } = c.req.valid('param');

    await Promise.all([flushProjections(), flushHistory()]);

    const task = await findTask(c.get('user').id, id);

    return c.json(
      await listRuns(found(task, MISSING).id, c.req.valid('query').before)
    );
  })
  .post('/:id/run', taskRun, rateLimit('messages'), idParam, async (c) => {
    const task = await runNow(
      c.get('user').id,
      c.req.valid('param').id,
      crypto.randomUUID()
    );

    return c.json({ task: found(task, MISSING) });
  })
  .delete('/:id', taskDeletion, idParam, async (c) => {
    found(await deleteTask(c.get('user').id, c.req.valid('param').id), MISSING);

    return c.body(null, 204);
  });

export default schedules;
