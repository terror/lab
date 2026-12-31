import { schema } from '@lab/db';
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';

import { requireUser } from './account/auth';
import { appPipeline } from './artifacts/apps';
import { db } from './core/db';
import { listed } from './core/records';

const HUNDREDTH = 100;

const DAY_MS = 24 * 60 * 60 * 1000;

const table = schema.milestone;

type Milestone = typeof table.$inferSelect;

async function firstApp(ownerId: string) {
  await appPipeline.flush();

  const { app } = schema;

  const [first] = await db
    .select({ at: app.updatedAt })
    .from(app)
    .where(eq(app.ownerId, ownerId))
    .orderBy(asc(app.updatedAt))
    .limit(1);

  return first?.at;
}

async function hundredthChat(ownerId: string) {
  const { conversation } = schema;

  const [chat] = await db
    .select({ at: conversation.createdAt })
    .from(conversation)
    .where(and(eq(conversation.ownerId, ownerId), listed))
    .orderBy(asc(conversation.createdAt), asc(conversation.id))
    .limit(1)
    .offset(HUNDREDTH - 1);

  return chat?.at;
}

async function hundredthRun(ownerId: string) {
  const run = schema.scheduledRun;

  const runs = db
    .select({
      at: run.startedAt,
      place:
        sql<number>`row_number() over (partition by ${run.taskId} order by ${run.id})`.as(
          'place'
        ),
    })
    .from(run)
    .where(
      and(
        eq(run.ownerId, ownerId),
        isNotNull(run.taskId),
        inArray(run.status, ['done', 'quiet'])
      )
    )
    .as('runs');

  const [reached] = await db
    .select({ at: runs.at })
    .from(runs)
    .where(eq(runs.place, HUNDREDTH))
    .orderBy(asc(runs.at))
    .limit(1);

  return reached?.at;
}

const reached = {
  app: firstApp,
  chat: hundredthChat,
  run: hundredthRun,
} satisfies Record<
  Milestone['name'],
  (ownerId: string) => Promise<Date | undefined>
>;

async function record(ownerId: string) {
  const known = await db.select().from(table).where(eq(table.ownerId, ownerId));

  const found = await Promise.all(
    table.name.enumValues
      .filter((name) => !known.some((milestone) => milestone.name === name))
      .map(async (name) => {
        const reachedAt = await reached[name](ownerId);

        return reachedAt ? [{ name, ownerId, reachedAt }] : [];
      })
  );

  const fresh = found.flat();

  if (fresh.length > 0) {
    await db.insert(table).values(fresh).onConflictDoNothing();
  }

  return [...known, ...fresh];
}

const milestones = new Hono().use(requireUser).get('/', async (c) => {
  const recent = (await record(c.get('user').id))
    .filter(({ reachedAt }) => Date.now() - reachedAt.getTime() < DAY_MS)
    .toSorted((a, b) => b.reachedAt.getTime() - a.reachedAt.getTime());

  return c.json({ milestone: recent[0]?.name ?? null });
});

export default milestones;
