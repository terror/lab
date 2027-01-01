import { schema } from '@lab/db';
import { and, eq, inArray, sql } from 'drizzle-orm';

import { type Person, pickPerson } from '../chats/named-people';
import { checkPeople, unchosen, workspacePeople } from '../chats/sharing';
import { db, lockChat } from '../core/db';
import {
  type AppPlace,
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

export async function appMembers(place: AppPlace) {
  return db
    .select({ id: schema.user.id, name: schema.user.name })
    .from(table)
    .innerJoin(schema.user, eq(schema.user.id, table.userId))
    .where(ofApp(table, place))
    .orderBy(schema.user.name, schema.user.id);
}

export async function appPeople(place: AppPlace) {
  const [people, members] = await Promise.all([
    workspacePeople(),
    db.select({ userId: table.userId }).from(table).where(ofApp(table, place)),
  ]);

  const chosen = new Set(members.map(({ userId }) => userId));

  return people.filter((person) => chosen.has(person.id));
}

export async function isGuest(userId: string, place: AppPlace) {
  return (
    (await db.$count(
      table,
      and(ofApp(table, place), eq(table.userId, userId))
    )) > 0
  );
}

async function changePeople(
  place: AppPlace,
  { adding, removing }: Record<'adding' | 'removing', readonly string[]>
) {
  const { artifactId, conversationId } = place;

  await appPipeline.flush();

  const removed = await db.transaction(async (tx) => {
    await lockChat(tx, conversationId);

    const live = await tx.$count(
      chats,
      and(eq(chats.id, conversationId), notTrashed)
    );

    found(
      live > 0 || (await usedApps(tx, conversationId)).has(artifactId),
      'App not found'
    );

    const rows = await tx
      .delete(table)
      .where(and(ofApp(table, place), inArray(table.userId, [...removing])))
      .returning({ userId: table.userId });

    if (adding.length > 0) {
      const added = await tx
        .insert(table)
        .values(adding.map((userId) => ({ ...place, userId })))
        .onConflictDoNothing()
        .returning({ userId: table.userId });

      await addToHomes(
        tx,
        added.map(({ userId }) => userId),
        place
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
  place: AppPlace,
  people: readonly string[]
) {
  await checkPeople(ownerId, people);

  await changePeople(place, {
    adding: people,
    removing: await unchosen(people),
  });
}

export async function shareApp(
  ownerId: string,
  place: AppPlace,
  { picked, shared }: { picked: readonly Person[]; shared: boolean }
) {
  const people = picked.map((person) => person.id);

  if (shared) {
    await checkPeople(ownerId, people);
  }

  await changePeople(place, {
    adding: shared ? people : [],
    removing: shared ? [] : people,
  });

  return (await appMembers(place)).map(({ name }) => name);
}

export async function shareAppWithNamed(
  ownerId: string,
  place: AppPlace,
  { person, shared }: { person: string; shared: boolean }
) {
  const picked = await pickPerson(ownerId, person, {
    members: async () => appMembers(place),
    shared,
    thing: 'app',
  });

  return shareApp(ownerId, place, { picked, shared });
}

export async function leaveApp(userId: string, place: AppPlace) {
  const [left] = await db
    .delete(table)
    .where(and(ofApp(table, place), eq(table.userId, userId)))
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
      const artifact = await readArtifact(row);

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
