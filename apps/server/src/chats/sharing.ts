import type { AgentChange, ConversationId } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { and, eq, inArray } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';

import { db } from '../core/db';
import { roster } from '../people/roster';
import { closeStreams } from './event-streams';

const table = schema.conversationMember;

export const sharedExtensions = [
  'codemode',
  'lab.artifacts',
  'lab.artifact-apps',
  'lab.ask',
  'lab.assistant',
  'lab.cards',
  'lab.compaction',
  'lab.delegate',
  'lab.errors',
  'lab.images',
  'lab.output',
  'lab.plan',
  'lab.spend',
  'lab.title',
  'lab.web',
] as const;

export const sharedAgent = {
  extensions: sharedExtensions.map((name) => ({ name })),
  instructions:
    'This is a shared chat: other people can read everything in it. Here you cannot see anyone’s private chats, memories, instructions, library, projects, schedules, connectors or computer. If someone asks for one of those, say that it stays private and that they can add what they need to this chat.',
} satisfies AgentChange;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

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

export async function setPeople(
  ownerId: string,
  id: ConversationId,
  people: readonly string[]
) {
  await checkPeople(ownerId, people);

  const unchosen = (await workspacePeople())
    .map((person) => person.id)
    .filter((userId) => !people.includes(userId));

  const removed = await db.transaction(async (tx) => {
    const rows = await tx
      .delete(table)
      .where(and(eq(table.conversationId, id), inArray(table.userId, unchosen)))
      .returning({ userId: table.userId });

    await addPeople(tx, id, people);

    return rows;
  });

  for (const { userId } of removed) {
    closeStreams(userId);
  }
}

export async function leaveChat(userId: string, id: ConversationId) {
  const rows = await db
    .delete(table)
    .where(and(eq(table.conversationId, id), eq(table.userId, userId)))
    .returning({ userId: table.userId });

  closeStreams(userId);

  return rows.length > 0;
}
