import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { schema } from '@lab/db';
import { userDocs } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { TIMEZONE_LENGTH } from '@lab/protocol/lengths';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { running } from '../chats/activity';
import { flushHistory } from '../chats/history';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import { found } from '../http/found';
import { rateLimit } from '../http/limits';
import { idParam, validator } from '../http/validator';
import { flushProjections } from '../pipelines/projections';
import { latestReports, listRuns } from './runs';
import { runTask } from './scheduler';
import {
  deleteTask,
  knownTimezone,
  listTasks,
  taskChats,
  taskFailure,
  toTask,
  updateTask,
} from './service';

const table = schema.scheduledTask;

const change = validator(
  'json',
  z.object({ enabled: z.boolean().optional(), quiet: z.boolean().optional() })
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

const schedules = new Hono()
  .use(requireUser)
  .get('/', async (c) => {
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
    await harness().commit(async (tx) => {
      (await tx.doc(userDocs.profile, c.get('user').id, null)).timezone =
        c.req.valid('json').timezone;
    }, BACKGROUND_CONTEXT);

    return c.body(null, 204);
  })
  .patch('/:id', idParam, change, async (c) => {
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
  .post('/:id/run', rateLimit('messages'), idParam, async (c) => {
    const [row] = await db
      .select()
      .from(table)
      .where(
        and(
          eq(table.id, c.req.valid('param').id),
          eq(table.ownerId, c.get('user').id)
        )
      );

    await runTask(found(row, MISSING));

    const [updated] = await db
      .update(table)
      .set({ lastError: null, lastRunAt: new Date() })
      .where(eq(table.id, c.req.valid('param').id))
      .returning();

    return c.json({ task: found(updated && toTask(updated), MISSING) });
  })
  .delete('/:id', idParam, async (c) => {
    found(await deleteTask(c.get('user').id, c.req.valid('param').id), MISSING);

    return c.body(null, 204);
  });

export default schedules;
