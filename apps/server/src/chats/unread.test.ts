import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  call,
  create,
  listed,
  pretendRunning,
  settle,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';

test('read conversations are not unread', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const read = () => call(headers, 'POST', `/conversations/${id}/read`);

  expect([await read(), await read()]).toEqual([
    { body: { changed: true }, status: 200 },
    { body: { changed: false }, status: 200 },
  ]);

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: {
      conversations: [listed(id, { unread: false })],
      next: null,
    },
    status: 200,
  });
});

test('unread conversations from the last day are listed with a preview', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const old = await create(headers);

  await settle();

  await db
    .update(schema.conversation)
    .set({ lastMessageAt: new Date(0) })
    .where(eq(schema.conversation.id, old));

  await db
    .update(schema.messageText)
    .set({ createdAt: new Date(0) })
    .where(eq(schema.messageText.conversationId, old));

  const ownerId = (await conversationOwner(id)) ?? '';

  await db.insert(schema.scheduledTask).values({
    conversationId: id,
    cron: '0 9 * * *',
    description: 'foo',
    ownerId,
    prompt: 'foo',
    timezone: 'UTC',
    title: 'foo',
  });

  const { body } = await call(headers, 'GET', '/conversations/unread');

  expect(body).toEqual({
    chats: [
      {
        failure: null,
        finishedAt: body.chats[0].finishedAt,
        id,
        preview: 'foo',
        projectId: null,
        scheduled: true,
        title: 'foo',
      },
    ],
    messages: [],
    runs: [],
    waiting: [],
  });

  await call(headers, 'POST', `/conversations/${id}/read`);

  expect(await call(headers, 'GET', '/conversations/unread')).toEqual({
    body: { chats: [], messages: [], runs: [], waiting: [] },
    status: 200,
  });
});

test('running conversations are listed with their start and plan step instead of as unread', async () => {
  const headers = await signIn();

  script(
    toolCall('plan_update', {
      steps: [
        { status: 'done', text: 'foo' },
        { status: 'active', text: 'bar' },
        { status: 'pending', text: 'baz' },
      ],
    }),
    fauxAssistantMessage('qux')
  );

  const id = await create(headers);

  await pretendRunning(id);

  const { body } = await call(headers, 'GET', '/conversations/unread');

  expect([typeof body.runs[0].startedAt, body]).toEqual([
    'string',
    {
      chats: [],
      messages: [],
      runs: [
        {
          id,
          projectId: null,
          startedAt: body.runs[0].startedAt,
          step: { count: 3, index: 2, label: 'bar' },
          title: 'foo',
          tool: null,
        },
      ],
      waiting: [],
    },
  ]);
});
