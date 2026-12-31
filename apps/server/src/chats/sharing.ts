import type { AgentChange, ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { templates } from '@lab/harness';
import { and, eq, inArray } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

import { roster } from '../account/roster';
import { type Transaction, db, lockChat } from '../core/db';
import { closeStreams } from '../http/user-streams';
import { validator } from '../http/validator';

export const PEOPLE_LIMIT = 50;

export const peopleSchema = z
  .array(z.string().min(1).max(100))
  .max(PEOPLE_LIMIT);

export const sharing = validator('json', z.object({ people: peopleSchema }));

export const sharingChange = validator(
  'json',
  z.object({
    person: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe('Their name, or first name if nobody else has it'),
    shared: z.boolean(),
  })
);

const table = schema.conversationMember;

export const sharedExtensions = [
  'codemode',
  'lab.answer',
  'lab.artifacts',
  'lab.artifact-apps',
  'lab.ask',
  'lab.assistant',
  'lab.cards',
  'lab.compaction',
  'lab.delegate',
  'lab.docs',
  'lab.errors',
  'lab.images',
  'lab.output',
  'lab.places',
  'lab.plan',
  'lab.spend',
  'lab.title',
  'lab.web',
] as const;

export const sharedAgent = {
  extensions: sharedExtensions.map((name) => ({ name })),
  instructions: templates.shared,
} satisfies AgentChange;

export async function workspacePeople() {
  const users = await roster(schema.user.name, schema.user.id);

  return users
    .filter(({ access }) => access === 'active')
    .map(({ id, image, name }) => ({ id, image, name }));
}

export async function checkPeople(ownerId: string, people: readonly string[]) {
  const known = new Set((await workspacePeople()).map(({ id }) => id));

  if (people.some((id) => id === ownerId || !known.has(id))) {
    throw new HTTPException(400, { message: 'Choose people who use Lab' });
  }
}

export async function chatPeople(ownerId: string, id: ConversationId) {
  const [people, members] = await Promise.all([
    workspacePeople(),
    db
      .select({ userId: table.userId })
      .from(table)
      .where(eq(table.conversationId, id)),
  ]);

  const following = new Set(members.map(({ userId }) => userId));

  return {
    owner: people.find((person) => person.id === ownerId) ?? null,
    people: people.filter((person) => following.has(person.id)),
  };
}

export async function addPeople(
  tx: Transaction,
  conversationId: ConversationId,
  people: readonly string[]
) {
  if (people.length > 0) {
    await tx
      .insert(table)
      .values(people.map((userId) => ({ conversationId, userId })))
      .onConflictDoNothing();
  }
}

export async function unchosen(people: readonly string[]) {
  return (await workspacePeople())
    .map((person) => person.id)
    .filter((userId) => !people.includes(userId));
}

export async function setPeople(
  ownerId: string,
  id: ConversationId,
  people: readonly string[]
) {
  await checkPeople(ownerId, people);

  const removing = await unchosen(people);

  const removed = await db.transaction(async (tx) => {
    await lockChat(tx, id);

    const rows = await tx
      .delete(table)
      .where(and(eq(table.conversationId, id), inArray(table.userId, removing)))
      .returning({ userId: table.userId });

    await addPeople(tx, id, people);

    return rows;
  });

  for (const { userId } of removed) {
    closeStreams(userId);
  }
}

export async function addToChat(
  ownerId: string,
  id: ConversationId,
  people: readonly string[]
) {
  await checkPeople(ownerId, people);

  await db.transaction(async (tx) => {
    await lockChat(tx, id);
    await addPeople(tx, id, people);
  });
}

export async function removeFromChat(
  id: ConversationId,
  people: readonly string[]
) {
  await db.transaction(async (tx) => {
    await lockChat(tx, id);

    await tx
      .delete(table)
      .where(
        and(eq(table.conversationId, id), inArray(table.userId, [...people]))
      );
  });

  for (const userId of people) {
    closeStreams(userId);
  }
}

export async function chatMembers(id: ConversationId) {
  return db
    .select({ id: schema.user.id, name: schema.user.name })
    .from(table)
    .innerJoin(schema.user, eq(schema.user.id, table.userId))
    .where(eq(table.conversationId, id))
    .orderBy(schema.user.name, schema.user.id);
}

export async function leaveChat(userId: string, id: ConversationId) {
  const rows = await db
    .delete(table)
    .where(and(eq(table.conversationId, id), eq(table.userId, userId)))
    .returning({ userId: table.userId });

  closeStreams(userId);

  return rows.length > 0;
}
