import { schema } from '@lab/db';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';

import { requireUser } from '../account/auth';
import { openApps } from '../artifacts/people';
import { db } from '../core/db';
import { contains, listed, openChats, readableChats } from '../core/records';
import { words } from '../core/text';
import { type Segment, searchMessages } from '../history/message-search';
import { searchText, validator } from '../http/validator';
import { searchLibrary } from '../library/service';
import { flushAll } from '../pipelines';
import { listTasks } from '../schedules/service';

const LIMIT = 50;

const conversation = schema.conversation;

type ChatResult = {
  entryId: number | null;
  id: number;
  projectId: number | null;
  readable: boolean;
  snippet: Segment[] | null;
  title: string | null;
  updatedAt: string;
};

function includesAll(text: string, query: string) {
  const lower = text.toLowerCase();

  return words(query).every((word) => lower.includes(word.toLowerCase()));
}

async function chats(userId: string, query: string): Promise<ChatResult[]> {
  const titled = await db
    .select({
      id: conversation.id,
      lastMessageAt: conversation.lastMessageAt,
      ownerId: conversation.ownerId,
      projectId: conversation.projectId,
      title: conversation.title,
    })
    .from(conversation)
    .where(
      and(
        openChats(userId),
        ...words(query).map((word) => contains(conversation.title, word))
      )
    )
    .orderBy(desc(conversation.lastMessageAt))
    .limit(LIMIT);

  const messages = await searchMessages(userId, query, {
    limit: LIMIT,
    shared: true,
  });

  const seen = new Set(titled.map(({ id }) => id));

  const results = [
    ...titled.map(({ id, lastMessageAt, ownerId, projectId, title }) => {
      const match = messages.find((message) => message.id === id);

      return {
        entryId: match?.entryId ?? null,
        id,
        projectId: ownerId === userId ? projectId : null,
        snippet: match?.snippet ?? null,
        title,
        updatedAt: lastMessageAt.toISOString(),
      };
    }),
    ...messages.filter(({ id }) => !seen.has(id)),
  ].slice(0, LIMIT);

  const readable = await db
    .select({ id: conversation.id })
    .from(conversation)
    .where(
      and(
        inArray(
          conversation.id,
          results.map(({ id }) => id)
        ),
        readableChats(userId)
      )
    );

  const own = new Set(readable.map(({ id }) => id));

  return results.map((result) => ({ ...result, readable: own.has(result.id) }));
}

async function projects(ownerId: string, query: string) {
  const rows = await db
    .select({
      chats: sql<number>`count(${conversation.id})::int`,
      id: schema.project.id,
      name: schema.project.name,
    })
    .from(schema.project)
    .leftJoin(
      conversation,
      and(eq(conversation.projectId, schema.project.id), listed)
    )
    .where(
      and(
        eq(schema.project.ownerId, ownerId),
        isNull(schema.project.deletedAt),
        ...words(query).map((word) => contains(schema.project.name, word))
      )
    )
    .groupBy(schema.project.id)
    .orderBy(schema.project.name)
    .limit(LIMIT);

  return rows;
}

async function schedules(ownerId: string, query: string) {
  return (await listTasks(ownerId))
    .filter(({ description, title }) =>
      includesAll(`${title} ${description}`, query)
    )
    .slice(0, LIMIT);
}

async function files(ownerId: string, query: string) {
  const entries = await searchLibrary(ownerId, { limit: LIMIT, search: query });

  return entries.map(({ createdAt, id, kind, name, size }) => ({
    createdAt,
    id,
    kind,
    name,
    size,
  }));
}

const query = validator('query', z.object({ q: searchText }));

const search = new Hono().use(requireUser).get('/', query, async (c) => {
  const ownerId = c.get('user').id;

  const { q } = c.req.valid('query');

  await flushAll();

  const [
    appResults,
    chatResults,
    projectResults,
    scheduleResults,
    fileResults,
  ] = await Promise.all([
    openApps(ownerId, words(q), LIMIT),
    chats(ownerId, q),
    projects(ownerId, q),
    schedules(ownerId, q),
    files(ownerId, q),
  ]);

  return c.json({
    apps: appResults,
    chats: chatResults,
    files: fileResults,
    projects: projectResults,
    schedules: scheduleResults,
  });
});

export default search;
