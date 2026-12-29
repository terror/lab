import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { db } from '../core/db';
import {
  contains,
  follows,
  isShared,
  notTrashed,
  openChat,
  requireChat,
} from '../core/records';
import { words } from '../core/text';
import { appPipeline, listApps } from './apps';

const chats = schema.conversation;

const table = schema.app;

const byPerson = isNull(chats.agent);

async function reachesOut(id: ConversationId) {
  const [chat, shared] = await Promise.all([
    db.$count(chats, and(eq(chats.id, id), byPerson)),
    isShared(id),
  ]);

  return chat > 0 && !shared;
}

export async function appChat(from: ConversationId, to = from) {
  const here = await requireChat(from);

  if (to === from || to === here.id) {
    return here;
  }

  if (!(await reachesOut(here.id))) {
    return undefined;
  }

  const [chat] = await db
    .select({ id: chats.id, ownerId: chats.ownerId })
    .from(chats)
    .where(and(openChat(here.ownerId, to), byPerson));

  return chat;
}

async function followedApps(userId: string, terms: readonly string[]) {
  await appPipeline.flush();

  const rows = await db
    .select({
      artifactId: table.artifactId,
      conversationId: table.conversationId,
      title: table.title,
      updatedAt: table.updatedAt,
    })
    .from(table)
    .innerJoin(chats, eq(chats.id, table.conversationId))
    .where(
      and(
        follows(userId),
        notTrashed,
        ...terms.map((term) => contains(table.title, term))
      )
    );

  return rows.map((row) => ({
    ...row,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function reachableApps(from: ConversationId, query = '') {
  const { id, ownerId } = await requireChat(from);

  if (!(await reachesOut(id))) {
    return [];
  }

  const terms = words(query);

  const apps = (
    await Promise.all([listApps(ownerId, terms), followedApps(ownerId, terms)])
  ).flat();

  const places = await db
    .select({ id: chats.id, owner: schema.user.name, ownerId: chats.ownerId })
    .from(chats)
    .innerJoin(schema.user, eq(schema.user.id, chats.ownerId))
    .where(
      and(
        inArray(
          chats.id,
          apps.map(({ conversationId }) => conversationId)
        ),
        byPerson
      )
    );

  const owners = new Map(places.map((place) => [place.id, place]));

  return apps
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .flatMap(({ artifactId, conversationId, title, updatedAt }) => {
      const place = owners.get(conversationId);

      return place
        ? [
            {
              chat: conversationId,
              id: artifactId,
              title,
              updatedAt,
              ...(place.ownerId === ownerId ? {} : { from: place.owner }),
            },
          ]
        : [];
    });
}
