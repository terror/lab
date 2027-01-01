import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { branch, call, create, entries, settle } from '../../test/client';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { flushProjections, project, projectAll } from './projections';

test('a chat that hasn’t changed isn’t written again', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await flushProjections();

  const written = () =>
    db
      .select({ by: sql<string>`${schema.conversation}.xmin::text` })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, id));

  const before = await written();

  await projectAll();

  expect(await written()).toEqual(before);
});

test('projections are restored from the harness', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await db
    .update(schema.conversation)
    .set({ lastMessageAt: new Date(0), title: null })
    .where(eq(schema.conversation.id, id));

  await projectAll();

  const { body } = await call(headers, 'GET', `/conversations/${id}/entries`);

  const message = body.items.find(
    ({ kind }: { kind: string }) => kind === 'lab.message'
  );

  expect(
    await db
      .select({
        lastMessageAt: schema.conversation.lastMessageAt,
        title: schema.conversation.title,
      })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, id))
  ).toEqual([
    { lastMessageAt: new Date(message.model[0].timestamp), title: 'foo' },
  ]);
});

test('a rename while a chat is being restored is kept', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await settle();

  const conversation = harness().conversation.bind(harness());

  spyOn(harness(), 'conversation').mockImplementationOnce(async (...args) => {
    await call(headers, 'PATCH', `/conversations/${id}`, { title: 'bar' });

    await Promise.race([flushProjections(), Bun.sleep(100)]);

    return conversation(...args);
  });

  await project(id);
  await flushProjections();

  expect(
    await db
      .select({ title: schema.conversation.title })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, id))
  ).toEqual([{ title: 'bar' }]);
});

test('a retried reply keeps its place when its chat is renamed', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const reply = (await entries(headers, id)).at(-1)!;

  const retried = await branch(headers, id, {
    entryId: reply.id,
    kind: 'retry',
  });

  const lastMessageAt = new Date(0);

  await db
    .update(schema.conversation)
    .set({ lastMessageAt })
    .where(eq(schema.conversation.id, retried));

  await call(headers, 'PATCH', `/conversations/${retried}`, { title: 'bar' });

  await settle();

  expect(
    await db
      .select({
        lastMessageAt: schema.conversation.lastMessageAt,
        title: schema.conversation.title,
      })
      .from(schema.conversation)
      .where(eq(schema.conversation.id, retried))
  ).toEqual([{ lastMessageAt, title: 'bar' }]);
});

test('a title with a null character is projected without it', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await call(headers, 'PATCH', `/conversations/${id}`, { title: 'foo\0bar' });

  const { body } = await call(headers, 'GET', '/conversations');

  expect(
    body.conversations.map(({ title }: { title: string }) => title)
  ).toEqual(['foobar']);
});
