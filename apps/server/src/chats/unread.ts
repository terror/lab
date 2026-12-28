import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { asksUser } from '@lab/protocol/activity';
import {
  and,
  between,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  notExists,
  or,
  sql,
} from 'drizzle-orm';

import type { User } from '../account/auth';
import { db } from '../core/db';
import { flushProjections } from '../pipelines/projections';
import { chatStates, running } from './activity';
import { ask } from './asks';
import { chatFailure } from './ending';
import { flushHistory } from './history';
import { plain } from './message-search';
import { readPlan } from './plan';

export const unreadColumn = sql<boolean>`coalesce(${schema.conversation.readAt} < ${schema.conversation.lastMessageAt}, true)`;

function planStep(steps: readonly { status: string; text: string }[]) {
  const at = steps.findIndex(({ status }) => status !== 'done');

  const step = steps[at];

  return step ? { count: steps.length, index: at + 1, label: step.text } : null;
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
    Promise.all(goingIds.map(readPlan)),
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
