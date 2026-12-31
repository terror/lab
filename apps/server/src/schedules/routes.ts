import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { computerPlaces } from '@lab/protocol/details';
import {
  SCHEDULE_CRON_LENGTH,
  SCHEDULE_PROMPT_LENGTH,
  SCHEDULE_TITLE_LENGTH,
  TIMEZONE_LENGTH,
} from '@lab/protocol/lengths';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { running } from '../chats/activity';
import { flushHistory } from '../chats/history';
import { flushProjections } from '../chats/projections';
import { db } from '../core/db';
import { toConversationId } from '../core/ids';
import { changeUserDoc } from '../core/user-docs';
import { found } from '../http/found';
import { command, columns } from '../http/command';
import { rateLimit } from '../http/limits';
import { plainText, positiveId, validator } from '../http/validator';
import { latestReports, listRuns } from './runs';
import { runNow } from './scheduler';
import {
  type ScheduleChange,
  deleteTask,
  knownTimezone,
  listTasks,
  taskChats,
  taskFailure,
  updateTask,
} from './service';

const table = schema.scheduledTask;

const change = validator(
  'json',
  z.object({
    computer: z.enum(computerPlaces).optional(),
    cron: z.string().max(SCHEDULE_CRON_LENGTH).optional(),
    enabled: z.boolean().optional(),
    prompt: plainText.trim().min(1).max(SCHEDULE_PROMPT_LENGTH).optional(),
    quiet: z.boolean().optional(),
    timezone: z.string().min(1).max(TIMEZONE_LENGTH).optional(),
    title: plainText.trim().min(1).max(SCHEDULE_TITLE_LENGTH).optional(),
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
  z.object({ id: positiveId.describe('Number of the task, from `lab schedules`') })
);

const taskSchema = z.object({
  description: z.string(),
  id: z.number(),
  nextRunAt: z.string().nullable(),
  title: z.string(),
});

const takes = { id: 'task' };

const answer = z.object({ task: taskSchema });

const schedules = new Hono()
  .use(requireUser)
  .get(
    '/',
    command(
      { about: 'See your scheduled tasks', agents: 'read', name: 'schedule_list' },
      z.object({ tasks: z.array(taskSchema) }),
      ({ tasks }) =>
        columns(
          ['Task', 'Title', 'When', 'Next'],
          tasks.map(({ description, id, nextRunAt, title }) => [String(id), title, description, nextRunAt ?? 'Paused']),
          'No scheduled tasks yet'
        )
    ),
    async (c) => {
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
  .patch(
    '/:id',
    command(
      [
        { about: 'Pause a scheduled task', agents: 'change', name: 'schedule_pause', set: { enabled: false }, takes },
        { about: 'Resume a paused task', agents: 'change', name: 'schedule_resume', set: { enabled: true }, takes },
        { about: 'Rename a scheduled task', agents: 'change', name: 'schedule_rename', takes: { ...takes, title: 'title' } },
      ],
      answer,
      ({ task }) => `${task.title} is ${task.nextRunAt ? `next on ${task.nextRunAt}` : 'paused'}`
    ),
    idParam, change, async (c) => {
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

    const [task] = await db
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.id, id), eq(table.ownerId, c.get('user').id)));

    return c.json(
      await listRuns(found(task, MISSING).id, c.req.valid('query').before)
    );
  })
  .post(
    '/:id/run',
    command(
      { about: 'Run a scheduled task now', agents: 'never', name: 'schedule_run', takes },
      answer,
      ({ task }) => `Started ${task.title}`
    ),
    rateLimit('messages'), idParam, async (c) => {
    const task = await runNow(
      c.get('user').id,
      c.req.valid('param').id,
      crypto.randomUUID()
    );

    return c.json({ task: found(task, MISSING) });
  })
  .delete(
    '/:id',
    command(
      { about: 'Delete a scheduled task', agents: 'never', asks: 'Delete this task? Its chat stays.', name: 'schedule_delete', takes },
      z.undefined(),
      () => 'Deleted the task'
    ),
    idParam, async (c) => {
    found(await deleteTask(c.get('user').id, c.req.valid('param').id), MISSING);

    return c.body(null, 204);
  });

export default schedules;
