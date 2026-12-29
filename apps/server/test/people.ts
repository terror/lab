import { schema } from '@lab/db';
import { eq } from 'drizzle-orm';

import { db } from '../src/core/db';
import { signIn } from './auth';
import { call, raw } from './client';

export async function person() {
  const headers = await signIn();

  const { body } = await call(headers, 'GET', '/auth/get-session');

  const id = body.user.id as string;

  const name = `foo ${id}`;

  await db.update(schema.user).set({ name }).where(eq(schema.user.id, id));

  return { headers, id, name };
}

export type Person = Awaited<ReturnType<typeof person>>;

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

export async function news({ headers }: Person) {
  const { body } = await call(headers, 'GET', '/conversations/unread');

  return {
    chats: body.chats.map(({ id }: { id: number }) => id),
    messages: body.messages.map(
      ({ from, preview }: { from: string; preview: string }) => [from, preview]
    ),
  };
}
