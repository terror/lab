import type { ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { type Person, pickPerson } from '../chats/named-people';
import { checkPeople, unchosen, workspacePeople } from '../chats/sharing';
import { db, lockChat } from '../core/db';
import {
  appKey,
  contains,
  follows,
  keepsApps,
  notTrashed,
  ofApp,
} from '../core/records';
import { found } from '../http/found';
import { closeStreams } from '../http/user-streams';
import { readArtifact } from '../transcript/artifacts';
import { appPipeline, kept, listApps, usedApps } from './apps';
import { addToHomes } from './home';

const app = schema.app;

const chats = schema.conversation;

const table = schema.appMember;

function sharing(id: ConversationId, artifactId: string) {
  return ofApp(table, { artifactId, conversationId: id });
}

export async function appMembers(id: ConversationId, artifactId: string) {
  return db
    .select({ id: schema.user.id, name: schema.user.name })
    .from(table)
    .innerJoin(schema.user, eq(schema.user.id, table.userId))
    .where(sharing(id, artifactId))
    .orderBy(schema.user.name, schema.user.id);
}

export async function appPeople(id: ConversationId, artifactId: string) {
  const [people, members] = await Promise.all([
    workspacePeople(),
    db
      .select({ userId: table.userId })
      .from(table)
      .where(sharing(id, artifactId)),
  ]);

  const chosen = new Set(members.map(({ userId }) => userId));

  return people.filter((person) => chosen.has(person.id));
}

export async function isGuest(
  userId: string,
  id: ConversationId,
  artifactId: string
) {
  return (
    (await db.$count(
      table,
      and(sharing(id, artifactId), eq(table.userId, userId))
    )) > 0
  );
}

async function changePeople(
  id: ConversationId,
  artifactId: string,
  { adding, removing }: Record<'adding' | 'removing', readonly string[]>
) {
  await appPipeline.flush();

  const removed = await db.transaction(async (tx) => {
    await lockChat(tx, id);

    const live = await tx.$count(chats, and(eq(chats.id, id), notTrashed));

    found(
      live > 0 || (await usedApps(tx, id)).has(artifactId),
      'App not found'
    );

    const rows = await tx
      .delete(table)
      .where(and(sharing(id, artifactId), inArray(table.userId, [...removing])))
      .returning({ userId: table.userId });

    if (adding.length > 0) {
      const added = await tx
        .insert(table)
        .values(
          adding.map((userId) => ({ artifactId, conversationId: id, userId }))
        )
        .onConflictDoNothing()
        .returning({ userId: table.userId });

      await addToHomes(
        tx,
        added.map(({ userId }) => userId),
        id,
        artifactId
      );
    }

    return rows;
  });

  for (const { userId } of removed) {
    closeStreams(userId);
  }
}

export async function setAppPeople(
  ownerId: string,
  id: ConversationId,
  artifactId: string,
  people: readonly string[]
) {
  await checkPeople(ownerId, people);

  await changePeople(id, artifactId, {
    adding: people,
    removing: await unchosen(people),
  });
}

export async function shareApp(
  ownerId: string,
  id: ConversationId,
  artifactId: string,
  { picked, shared }: { picked: readonly Person[]; shared: boolean }
) {
  const people = picked.map((person) => person.id);

  if (shared) {
    await checkPeople(ownerId, people);
  }

  await changePeople(id, artifactId, {
    adding: shared ? people : [],
    removing: shared ? [] : people,
  });

  return (await appMembers(id, artifactId)).map(({ name }) => name);
}

export async function shareAppWithNamed(
  ownerId: string,
  id: ConversationId,
  artifactId: string,
  { person, shared }: { person: string; shared: boolean }
) {
  const picked = await pickPerson(ownerId, person, {
    members: async () => appMembers(id, artifactId),
    shared,
    thing: 'app',
  });

  return shareApp(ownerId, id, artifactId, { picked, shared });
}

export async function leaveApp(
  userId: string,
  id: ConversationId,
  artifactId: string
) {
  const [left] = await db
    .delete(table)
    .where(and(sharing(id, artifactId), eq(table.userId, userId)))
    .returning({ id: table.artifactId });

  closeStreams(userId);

  return left;
}

async function followedApps(userId: string, terms: readonly string[]) {
  await appPipeline.flush();

  const rows = await db
    .select({
      artifactId: app.artifactId,
      chat: sql<boolean>`${notTrashed}`,
      conversationId: app.conversationId,
      from: schema.user.name,
      title: app.title,
      updatedAt: app.updatedAt,
    })
    .from(app)
    .innerJoin(chats, eq(chats.id, app.conversationId))
    .innerJoin(schema.user, eq(schema.user.id, chats.ownerId))
    .where(
      and(
        follows(userId),
        kept,
        keepsApps,
        ...terms.map((term) => contains(app.title, term))
      )
    );

  return rows.map((row) => ({
    ...row,
    guest: false,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

async function guestApps(userId: string, terms: readonly string[]) {
  await appPipeline.flush();

  const rows = await db
    .select({
      artifactId: table.artifactId,
      conversationId: table.conversationId,
      from: schema.user.name,
      joinedAt: table.joinedAt,
      updatedAt: app.updatedAt,
    })
    .from(table)
    .innerJoin(chats, eq(chats.id, table.conversationId))
    .innerJoin(schema.user, eq(schema.user.id, chats.ownerId))
    .leftJoin(
      app,
      and(
        eq(app.conversationId, table.conversationId),
        eq(app.artifactId, table.artifactId)
      )
    )
    .where(and(eq(table.userId, userId), keepsApps));

  const apps = await Promise.all(
    rows.map(async ({ joinedAt, updatedAt, ...row }) => {
      const artifact = await readArtifact(row.conversationId, row.artifactId);

      const title = artifact?.title;

      return title !== undefined &&
        terms.every((term) => title.toLowerCase().includes(term.toLowerCase()))
        ? [
            {
              ...row,
              chat: false,
              guest: true,
              title,
              updatedAt: (updatedAt ?? joinedAt).toISOString(),
            },
          ]
        : [];
    })
  );

  return apps.flat();
}

export async function openApps(
  userId: string,
  terms: readonly string[],
  limit?: number
) {
  const [own, followed, guest] = await Promise.all([
    listApps(userId, terms, limit),
    followedApps(userId, terms),
    guestApps(userId, terms),
  ]);

  const shared = new Map(
    [...guest, ...followed].map((shown) => [appKey(shown), shown])
  );

  return [
    ...own.map((shown) => ({ ...shown, from: null, guest: false })),
    ...shared.values(),
  ]
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit);
}
