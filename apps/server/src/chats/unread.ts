import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { cut } from '@lab/protocol/text';
import {
  type SQL,
  and,
  between,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  max,
  not,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import type { User } from '../account/auth';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { lasting, listed, liveChatsOf, openChats } from '../core/records';
import { plain } from '../core/text';
import { flushHistory } from '../history/pipeline';
import { messageData, recentMessages } from '../transcript/message-entry';
import { askedBy } from '../transcript/payer';
import { chatStates, running } from './activity';
import { wanted } from './asks';
import { chatFailure } from './ending';
import { planStep, readPlan } from './plan';
import { flushProjections } from './projections';

export const unreadColumn = sql<boolean>`coalesce(${schema.conversation.readAt} < ${schema.conversation.lastMessageAt}, true)`;

function readAtBy(userId: string) {
  const table = schema.conversation;

  return sql`case when ${table.ownerId} = ${userId} then ${table.readAt} else ${schema.conversationMember.readAt} end`;
}

export function unreadBy(userId: string) {
  return sql<boolean>`coalesce(${readAtBy(userId)} < ${schema.conversation.lastMessageAt}, true)`;
}

function newsBy(userId: string) {
  return sql<boolean>`coalesce(${readAtBy(userId)} < ${schema.conversation.lastMessageAt} - interval '1 microsecond', true)`;
}

const newsColumn = sql<boolean>`coalesce(${schema.conversation.readAt} < ${schema.conversation.lastMessageAt} - interval '1 microsecond', true)`;

export function membership(userId: string) {
  const member = schema.conversationMember;

  return and(
    eq(member.conversationId, schema.conversation.id),
    eq(member.userId, userId)
  );
}

const PREVIEW_LENGTH = 280;

const DAY_MS = 24 * 60 * 60 * 1000;

const recent = sql`now() - interval '24 hours'`;

const LIMIT = 50;

async function sharedNews(userId: string, busy: ReadonlySet<ConversationId>) {
  const table = schema.conversation;

  const rows = await db
    .select({
      finishedAt: table.lastMessageAt,
      id: table.id,
      memberReadAt: schema.conversationMember.readAt,
      owner: { id: schema.user.id, name: schema.user.name },
      ownerReadAt: table.readAt,
      projectId: table.projectId,
      title: table.title,
    })
    .from(table)
    .innerJoin(schema.user, eq(schema.user.id, table.ownerId))
    .leftJoin(schema.conversationMember, membership(userId))
    .where(
      and(
        isNotNull(table.sharedAt),
        openChats(userId),
        newsBy(userId),
        gt(table.lastMessageAt, recent)
      )
    )
    .orderBy(desc(table.lastMessageAt), desc(table.id))
    .limit(LIMIT);

  const news = await Promise.all(
    rows.map(async ({ memberReadAt, owner, ownerReadAt, ...row }) => {
      const conversation = await harness().conversation(
        row.id,
        BACKGROUND_CONTEXT
      );

      const readAt = owner.id === userId ? ownerReadAt : memberReadAt;

      const since = Math.max(readAt?.getTime() ?? 0, Date.now() - DAY_MS);

      const entries = conversation
        ? await recentMessages(conversation, since)
        : [];

      const messages = entries.flatMap((entry) => {
        const data = messageData(entry);

        return data
          ? [
              {
                author:
                  data.sender.kind === 'person'
                    ? data.sender
                    : { ...owner, asked: true },
                mentioned: data.mentions?.includes(userId) === true,
                sentAt: new Date(entry.model?.[0]?.timestamp ?? row.finishedAt),
                text: data.text,
              },
            ]
          : [];
      });

      const [latest] = messages;

      if (!latest) {
        return {};
      }

      const fresh = messages.filter(({ sentAt }) => !readAt || sentAt > readAt);

      const asked = fresh.find(({ author }) => author.asked);

      const mention = fresh.find(({ mentioned }) => mentioned);

      const written =
        latest.author.id === userId
          ? []
          : [...new Set([latest, mention ?? latest])];

      return {
        answered:
          asked?.author.id === userId && !busy.has(row.id)
            ? {
                ...row,
                finishedAt: asked.sentAt,
                projectId: owner.id === userId ? row.projectId : null,
              }
            : undefined,
        messages: written.map(({ author, mentioned, sentAt, text }) => ({
          from: author.name,
          id: row.id,
          mentioned,
          preview: cut(plain(text), PREVIEW_LENGTH) || 'Sent a file',
          sentAt: sentAt.toISOString(),
          title: row.title,
        })),
      };
    })
  );

  return {
    answered: news.flatMap(({ answered }) => answered ?? []),
    messages: news.flatMap(({ messages }) => messages ?? []),
  };
}

export async function listUnread(user: User) {
  await Promise.all([flushProjections(), flushHistory()]);

  const table = schema.conversation;

  const owned = liveChatsOf(user.id);

  const text = schema.messageText;

  const task = schema.scheduledTask;

  const run = schema.scheduledRun;

  const busyIds = await running();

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

  const newest = alias(text, 'newest');

  const byTask = exists(
    db
      .select({ id: run.id })
      .from(run)
      .where(
        and(
          eq(run.conversationId, table.id),
          or(
            eq(run.status, 'running'),
            eq(
              run.entryId,
              db
                .select({ id: max(newest.entryId) })
                .from(newest)
                .where(
                  and(
                    eq(newest.conversationId, table.id),
                    eq(newest.role, 'user')
                  )
                )
            )
          )
        )
      )
  );

  const unread = (condition: SQL | undefined) =>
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
          condition,
          or(isNull(table.agent), byTask),
          isNull(table.sharedAt),
          newsColumn,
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
      .limit(LIMIT);

  const [rows, asides, runs, attended] = await Promise.all([
    unread(listed),
    unread(eq(table.aside, true)),
    db
      .select({
        id: table.id,
        ownerId: table.ownerId,
        projectId: table.projectId,
        title: table.title,
      })
      .from(table)
      .where(and(lasting, openChats(user.id), inArray(table.id, [...busyIds])))
      .orderBy(desc(table.lastMessageAt), desc(table.id)),
    db
      .select({ id: table.id })
      .from(table)
      .where(
        and(
          inArray(table.id, [...busyIds]),
          isNotNull(table.agent),
          not(byTask)
        )
      ),
  ]);

  const asked = await askedBy(user.id, runs);

  const active = runs
    .filter(({ id }) => asked.has(id))
    .map(({ ownerId, projectId, ...chat }) => ({
      ...chat,
      attended: attended.some(({ id }) => id === chat.id),
      projectId: ownerId === user.id ? projectId : null,
    }));

  const news = await sharedNews(user.id, busyIds);

  const busy = new Set(active.map(({ id }) => id));

  const states = await chatStates([...busy]);

  const asks = ({ id }: { id: ConversationId }) =>
    states.get(id)?.activity === 'asking';

  const asking = active
    .filter(asks)
    .flatMap(({ attended: unasked, ...chat }) => {
      const ask = wanted(states.get(chat.id)?.unanswered ?? []);

      return unasked && ask?.kind === 'question' ? [] : [{ ...chat, ask }];
    });

  const going = active.filter((chat) => !asks(chat) && !chat.attended);

  const finished = [
    ...[...rows, ...asides].filter(({ id }) => !busy.has(id)),
    ...news.answered,
  ];

  const ids = finished.map(({ id }) => id);

  const goingIds = going.map(({ id }) => id);

  const latest = db
    .select({
      createdAt: text.createdAt,
      preview: sql<string>`left(${text.text}, ${PREVIEW_LENGTH})`.as('preview'),
    })
    .from(text)
    .where(
      and(
        eq(text.conversationId, table.id),
        eq(text.role, 'assistant'),
        notExists(quiet)
      )
    )
    .orderBy(desc(text.entryId))
    .limit(1)
    .as('latest');

  const [previews, scheduled, starts, plans, failures] = await Promise.all([
    db
      .select({
        createdAt: latest.createdAt,
        id: table.id,
        preview: latest.preview,
      })
      .from(table)
      .crossJoinLateral(latest)
      .where(inArray(table.id, ids)),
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

  const aside = new Set(asides.map(({ id }) => id));

  const done = finished.map(({ finishedAt, id, projectId, title }, index) => {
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
  });

  return {
    asides: done.filter(({ id }) => aside.has(id)),
    chats: done.filter(({ id }) => !aside.has(id)),
    messages: news.messages,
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
    waiting: asking,
  };
}
