import { schema } from '@lab/db';
import { onTestFinished } from 'bun:test';
import { and, eq, sql } from 'drizzle-orm';

import { type Transaction, db } from '../src/core/db';
import { FIRST_WORKSPACE } from '../src/core/workspaces';
import { idOf, signIn } from './auth';
import { anotherWorkspace, call, raw, until } from './client';

export async function person() {
  const headers = await signIn();

  const id = await idOf(headers);

  const name = `foo ${id}`;

  await db.update(schema.user).set({ name }).where(eq(schema.user.id, id));

  return { headers, id, name };
}

export type Person = Awaited<ReturnType<typeof person>>;

type Member = typeof schema.workspaceMember.$inferInsert;

export async function join(userId: string, values: Partial<Member> = {}) {
  const { workspaceMember } = schema;

  const email = `${userId}@bar.test`;

  await db.insert(workspaceMember).values({
    email,
    userId,
    workspaceId: await anotherWorkspace(),
    ...values,
  });

  onTestFinished(async () => {
    await db.delete(workspaceMember).where(eq(workspaceMember.email, email));
  });
}

export async function secondWorkspaceOf({ id: ownerId }: Person) {
  await join(ownerId);

  const [project] = await db
    .insert(schema.project)
    .values({ name: 'foo', ownerId, workspaceId: await anotherWorkspace() })
    .returning({ id: schema.project.id });

  return project!.id;
}

export function leaveFirst(userId: string) {
  const { workspaceMember } = schema;

  return db
    .delete(workspaceMember)
    .where(
      and(
        eq(workspaceMember.userId, userId),
        eq(workspaceMember.workspaceId, FIRST_WORKSPACE)
      )
    );
}

export function say(
  { headers }: Person,
  id: number,
  content: string,
  body?: object
) {
  return call(headers, 'POST', `/conversations/${id}/messages`, {
    content,
    ...body,
  });
}

export async function status(
  headers: Headers,
  method: string,
  path: string,
  body?: unknown
) {
  const response = await raw(headers, path, method, body);

  await response.body?.cancel();

  return response.status;
}

type Step = (tx: Transaction) => Promise<unknown>;

export async function blocked(
  hold: Step,
  requests: (() => ReturnType<typeof call>)[],
  after?: Step
) {
  const waiting = sql`
    not granted and pid in (
      select pid from pg_locks
      join pg_database on pg_database.oid = pg_locks.database
      where datname = current_database()
    )
  `;

  const { started } = await db.transaction(async (tx) => {
    await hold(tx);

    const pending: ReturnType<typeof call>[] = [];

    for (const request of requests) {
      pending.push(request());

      await until(
        `request ${pending.length} to wait for the lock`,
        async () => (await tx.$count(sql`pg_locks`, waiting)) >= pending.length
      );
    }

    await after?.(tx);

    return { started: pending };
  });

  return (await Promise.all(started)).map((response) => response.status);
}

export async function news({ headers }: Person) {
  const { body } = await call(headers, 'GET', '/conversations/unread');

  return {
    chats: body.chats.map(({ id }: { id: number }) => id),
    messages: body.messages.map(
      ({ from, preview }: { from: string; preview: string }) => [from, preview]
    ),
  };
}
