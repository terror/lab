import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type ConversationId,
  InboxDoc,
  LiveDoc,
} from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import {
  type LiveCall,
  PlanDoc,
  asksUser,
  chatActivity,
  hasQueued,
  liveCalls,
  readApproval,
  readDetails,
} from '@lab/harness';
import {
  type AnyColumn,
  type SQL,
  and,
  asc,
  between,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import type { User } from '../account/auth';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { flushProjections } from '../pipelines/projections';
import { sortSchema } from '../schemas';
import { chatFailure } from './ending';
import { flushHistory } from './history';
import { plain } from './message-search';

export const listSchema = z.object({
  cursor: z.string().min(1).max(2_000).optional(),
  filter: z.enum(['all', 'pinned', 'recent']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  project: z.coerce.number().int().positive().optional(),
  sort: sortSchema.default('activity'),
});

type Sort = z.infer<typeof sortSchema>;

type SortColumns = Record<'createdAt' | 'lastMessageAt' | 'title', AnyColumn>;

function timestamp(value: string) {
  const iso = `${value.replace(' ', 'T')}Z`;

  const date = new Date(iso);

  return (
    /^(?!0000)\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 19) === iso.slice(0, 19)
  );
}

const valueTypes = {
  boolean: (value: string) => value === 'true' || value === 'false',
  text: (value: string) => !value.includes('\0'),
  timestamp,
};

type ValueType = keyof typeof valueTypes;

const sorts: Record<
  Sort,
  {
    ascending: boolean;
    keys: (columns: SortColumns) => SQL[];
    types: ValueType[];
  }
> = {
  activity: {
    ascending: false,
    keys: ({ lastMessageAt }) => [sql`${lastMessageAt}`],
    types: ['timestamp'],
  },
  created: {
    ascending: false,
    keys: ({ createdAt }) => [sql`${createdAt}`],
    types: ['timestamp'],
  },
  title: {
    ascending: true,
    keys: ({ title }) => [
      sql`${title} is null`,
      sql`lower(coalesce(${title}, ''))`,
    ],
    types: ['boolean', 'text'],
  },
};

const positionSchema = z.tuple([z.array(z.string()), z.number().int()]);

function encode(values: string[], id: number) {
  return Buffer.from(JSON.stringify([values, id])).toString('base64url');
}

function decode(cursor: string) {
  try {
    return positionSchema.parse(
      JSON.parse(Buffer.from(cursor, 'base64url').toString())
    );
  } catch {
    throw new HTTPException(400, { message: 'Invalid cursor' });
  }
}

export const unreadColumn = sql<boolean>`coalesce(${schema.conversation.readAt} < ${schema.conversation.lastMessageAt}, true)`;

const filters = {
  all: () => isNull(schema.conversation.deletedAt),
  pinned: () =>
    and(
      isNotNull(schema.conversation.pinnedAt),
      isNull(schema.conversation.deletedAt)
    ),
  recent: () =>
    and(
      isNull(schema.conversation.pinnedAt),
      isNull(schema.conversation.projectId),
      isNull(schema.conversation.sharedAt),
      isNull(schema.conversation.deletedAt)
    ),
};

function after(cursor: string, sort: Sort) {
  const { ascending, keys, types } = sorts[sort];

  const [values, id] = decode(cursor);

  if (
    values.length !== types.length ||
    types.some((type, index) => !valueTypes[type](values[index] ?? ''))
  ) {
    throw new HTTPException(400, { message: 'Invalid cursor' });
  }

  const columns = [
    ...keys(schema.conversation),
    sql`${schema.conversation.id}`,
  ];

  const position = [
    ...values.map(
      (value, index) => sql`${value}::${sql.raw(types[index] ?? 'text')}`
    ),
    sql`${id}`,
  ];

  const row = sql`(${sql.join(columns, sql`, `)})`;

  const target = sql`(${sql.join(position, sql`, `)})`;

  return ascending ? sql`${row} > ${target}` : sql`${row} < ${target}`;
}

export async function running() {
  const { tasks } = await harness().inspect(BACKGROUND_CONTEXT);

  return new Set<ConversationId>(
    tasks
      .filter(({ record }) => !record.background)
      .map(({ record }) => record.conversationId)
  );
}

function ask({ callId, details }: LiveCall) {
  const approval = readApproval(details);

  if (approval && approval.decision === undefined) {
    const { action, summary } = approval;

    return { action, callId, kind: 'approval' as const, summary };
  }

  const asked = readDetails('ask_user', details);

  return asked
    ? {
        callId,
        kind: 'question' as const,
        options: asked.options,
        question: asked.question,
      }
    : null;
}

export async function chatState(id: ConversationId) {
  const [live, inbox] = await Promise.all([
    harness().snapshot(LiveDoc, id, BACKGROUND_CONTEXT),
    harness().snapshot(InboxDoc, id, BACKGROUND_CONTEXT),
  ]);

  return {
    activity: chatActivity(live, inbox),
    calls: liveCalls(live),
    queued: hasQueued(inbox),
  };
}

async function chatStates(ids: ConversationId[]) {
  const states = await Promise.all(ids.map(chatState));

  return new Map(ids.map((id, index) => [id, states[index]]));
}

async function waiting(ids: ConversationId[]) {
  const states = await chatStates(ids);

  return new Set(ids.filter((id) => states.get(id)?.activity === 'asking'));
}

export async function awaited(id: ConversationId, callId: string) {
  const { calls } = await chatState(id);

  return calls.some((call) => call.callId === callId && call.status !== 'done');
}

function planStep(steps: readonly { status: string; text: string }[]) {
  const at = steps.findIndex(({ status }) => status !== 'done');

  const step = steps[at];

  return step ? { count: steps.length, index: at + 1, label: step.text } : null;
}

export async function listConversations(
  user: User,
  { cursor, filter, limit, project, sort }: z.infer<typeof listSchema>
) {
  await flushProjections();

  const { ascending, keys } = sorts[sort];

  const order = ascending ? asc : desc;

  const position = sql<string[]>`array[${sql.join(
    keys(schema.conversation).map((key) => sql`(${key})::text`),
    sql`, `
  )}]`;

  const rows = await db
    .select({
      id: schema.conversation.id,
      pinnedAt: schema.conversation.pinnedAt,
      position,
      projectId: schema.conversation.projectId,
      sharedAt: schema.conversation.sharedAt,
      title: schema.conversation.title,
      unread: unreadColumn,
    })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.ownerId, user.id),
        filters[filter](),
        project === undefined
          ? undefined
          : eq(schema.conversation.projectId, project),
        cursor === undefined ? undefined : after(cursor, sort)
      )
    )
    .orderBy(
      ...keys(schema.conversation).map((key) => order(key)),
      order(schema.conversation.id)
    )
    .limit(limit + 1);

  const page = rows.slice(0, limit);

  const last = page.at(-1);

  const next =
    last && rows.length > limit ? encode(last.position, last.id) : undefined;

  const busy = await running();

  const asking = await waiting(
    page.filter(({ id }) => busy.has(id)).map(({ id }) => id)
  );

  return {
    conversations: page.map((row) => ({
      id: row.id,
      owned: true,
      pinned: row.pinnedAt !== null,
      projectId: row.projectId,
      running: busy.has(row.id),
      shared: row.sharedAt !== null,
      title: row.title,
      unread: row.unread && !busy.has(row.id),
      waiting: asking.has(row.id),
    })),
    next: next ?? null,
  };
}

const SHARED_LIMIT = 100;

export async function listShared(userId: string) {
  await flushProjections();

  const table = schema.conversation;

  const member = schema.conversationMember;

  const rows = await db
    .select({
      id: table.id,
      ownerId: table.ownerId,
      title: table.title,
      unread: sql<boolean>`coalesce(case when ${table.ownerId} = ${userId} then ${table.readAt} else ${member.readAt} end < ${table.lastMessageAt}, true)`,
    })
    .from(table)
    .leftJoin(
      member,
      and(eq(member.conversationId, table.id), eq(member.userId, userId))
    )
    .where(
      and(
        isNotNull(table.sharedAt),
        isNull(table.deletedAt),
        or(
          isNotNull(member.userId),
          and(
            eq(table.ownerId, userId),
            isNull(table.pinnedAt),
            isNull(table.projectId)
          )
        )
      )
    )
    .orderBy(desc(table.lastMessageAt), desc(table.id))
    .limit(SHARED_LIMIT);

  const busy = await running();

  const asking = await waiting(
    rows.filter(({ id }) => busy.has(id)).map(({ id }) => id)
  );

  return rows.map(({ id, ownerId, title, unread }) => ({
    id,
    owned: ownerId === userId,
    running: busy.has(id),
    shared: true,
    title,
    unread: unread && !busy.has(id),
    waiting: ownerId === userId && asking.has(id),
  }));
}

const PREVIEW_LENGTH = 280;

export async function listUnread(user: User) {
  await Promise.all([flushProjections(), flushHistory()]);

  const table = schema.conversation;

  const owned = and(eq(table.ownerId, user.id), isNull(table.deletedAt));

  const text = schema.messageText;

  const task = schema.scheduledTask;

  const run = schema.scheduledRun;

  const recent = sql`now() - interval '24 hours'`;

  const quiet = db
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.conversationId, text.conversationId),
        eq(run.status, 'quiet'),
        between(text.entryId, run.entryId, run.answerId)
      )
    );

  const [rows, active] = await Promise.all([
    db
      .select({
        finishedAt: table.lastMessageAt,
        id: table.id,
        projectId: table.projectId,
        title: table.title,
      })
      .from(table)
      .where(
        and(
          owned,
          unreadColumn,
          or(
            gt(table.lastMessageAt, recent),
            exists(
              db
                .select({ id: text.entryId })
                .from(text)
                .where(
                  and(
                    eq(text.conversationId, table.id),
                    eq(text.role, 'assistant'),
                    gt(text.createdAt, recent),
                    notExists(quiet)
                  )
                )
            )
          )
        )
      )
      .orderBy(desc(table.lastMessageAt), desc(table.id))
      .limit(50),
    db
      .select({
        id: table.id,
        projectId: table.projectId,
        title: table.title,
      })
      .from(table)
      .where(and(owned, inArray(table.id, [...(await running())])))
      .orderBy(desc(table.lastMessageAt), desc(table.id)),
  ]);

  const busy = new Set(active.map(({ id }) => id));

  const states = await chatStates([...busy]);

  const asks = ({ id }: { id: ConversationId }) =>
    states.get(id)?.activity === 'asking';

  const asking = active.filter(asks);

  const going = active.filter((chat) => !asks(chat));

  const finished = rows.filter(({ id }) => !busy.has(id));

  const ids = finished.map(({ id }) => id);

  const goingIds = going.map(({ id }) => id);

  const [previews, scheduled, starts, plans, failures] = await Promise.all([
    db
      .selectDistinctOn([text.conversationId], {
        createdAt: text.createdAt,
        id: text.conversationId,
        preview: sql<string>`left(${text.text}, ${PREVIEW_LENGTH})`,
      })
      .from(text)
      .where(
        and(
          inArray(text.conversationId, ids),
          eq(text.role, 'assistant'),
          notExists(quiet)
        )
      )
      .orderBy(text.conversationId, desc(text.entryId)),
    db
      .select({ id: task.conversationId })
      .from(task)
      .where(inArray(task.conversationId, ids)),
    db
      .selectDistinctOn([text.conversationId], {
        id: text.conversationId,
        startedAt: text.createdAt,
      })
      .from(text)
      .where(and(inArray(text.conversationId, goingIds), eq(text.role, 'user')))
      .orderBy(text.conversationId, desc(text.entryId)),
    Promise.all(
      goingIds.map((id) => harness().snapshot(PlanDoc, id, BACKGROUND_CONTEXT))
    ),
    Promise.all(ids.map(chatFailure)),
  ]);

  const answers = new Map(previews.map((answer) => [answer.id, answer]));

  const tasks = new Set(scheduled.map(({ id }) => id));

  const started = new Map(starts.map(({ id, startedAt }) => [id, startedAt]));

  return {
    chats: finished.map(({ finishedAt, id, projectId, title }, index) => {
      const answer = answers.get(id);

      const failure = failures[index] ?? null;

      return {
        failure,
        finishedAt: (failure
          ? finishedAt
          : (answer?.createdAt ?? finishedAt)
        ).toISOString(),
        id,
        preview: plain(answer?.preview ?? ''),
        projectId,
        scheduled: tasks.has(id),
        title,
      };
    }),
    runs: going.map(({ id, projectId, title }, index) => ({
      id,
      projectId,
      startedAt: started.get(id)?.toISOString() ?? null,
      step: planStep(plans[index]?.steps ?? []),
      title,
      tool:
        states.get(id)?.calls.findLast(({ status }) => status === 'running')
          ?.name ?? null,
    })),
    waiting: asking.map(({ id, projectId, title }) => ({
      ask: states.get(id)?.calls.filter(asksUser).map(ask).at(0) ?? null,
      id,
      projectId,
      title,
    })),
  };
}
