import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { db } from '../core/db';
import { isShared, openApp, requireChat } from '../core/records';
import { words } from '../core/text';
import { openApps } from './people';

const chats = schema.conversation;

const byPerson = isNull(chats.agent);

async function reachesOut(id: ConversationId) {
  const [chat, shared] = await Promise.all([
    db.$count(chats, and(eq(chats.id, id), byPerson)),
    isShared(id),
  ]);

  return chat > 0 && !shared;
}

export async function appChat(
  from: ConversationId,
  artifactId: string,
  to = from
) {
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
    .where(and(openApp(here.ownerId, to, artifactId), byPerson));

  return chat;
}

export async function reachableApps(from: ConversationId, query = '') {
  const { id, ownerId } = await requireChat(from);

  if (!(await reachesOut(id))) {
    return [];
  }

  const apps = await openApps(ownerId, words(query));

  const places = await db
    .select({ id: chats.id })
    .from(chats)
    .where(
      and(
        inArray(
          chats.id,
          apps.map(({ conversationId }) => conversationId)
        ),
        byPerson
      )
    );

  const reachable = new Set(places.map((place) => place.id));

  return apps
    .filter(({ conversationId }) => reachable.has(conversationId))
    .map(({ artifactId, conversationId, from: sharer, title, updatedAt }) => ({
      chat: conversationId,
      from: sharer,
      id: artifactId,
      title,
      updatedAt,
    }));
}
