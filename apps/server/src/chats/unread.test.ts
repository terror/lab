import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { idOf, signIn } from '../../test/auth';
import {
  answer,
  call,
  create,
  entries,
  listed,
  pretendRunning,
  saveTask,
  settle,
  untilAsked,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';

test('read conversations are not unread', async () => {
  const headers = await signIn();

  const id = await create(headers);

  expect(await call(headers, 'POST', `/conversations/${id}/read`)).toEqual({
    body: null,
    status: 204,
  });

  expect(await call(headers, 'GET', '/conversations')).toEqual({
    body: {
      conversations: [listed(id, { activity: 'idle', unread: false })],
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

  await saveTask(await idOf(headers), { conversationId: id });

  const { body } = await call(headers, 'GET', '/conversations/unread');

  expect(body).toEqual({
    asides: [],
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
    body: { asides: [], chats: [], messages: [], runs: [], waiting: [] },
    status: 200,
  });
});

test('each unread chat shows its own newest answer, and none when its answers all came from a quiet run', async () => {
  const headers = await signIn();

  const first = await create(headers);

  script(fauxAssistantMessage('bar'));

  await call(headers, 'POST', `/conversations/${first}/messages`, {
    content: 'foo',
  });
  await settle(first);

  script(fauxAssistantMessage('baz'));

  const second = await create(headers);

  const silent = await create(headers);

  await settle();

  const messages = await entries(headers, silent);

  await db.insert(schema.scheduledRun).values({
    answerId: messages.at(-1)!.id,
    conversationId: silent,
    entryId: messages[0]!.id,
    note: 'foo',
    ownerId: await idOf(headers),
    quiet: true,
    reported: false,
    requestId: crypto.randomUUID(),
    status: 'quiet',
  });

  const { body } = await call(headers, 'GET', '/conversations/unread');

  expect(
    body.chats.map(({ id, preview }: { id: number; preview: string }) => [
      id,
      preview,
    ])
  ).toEqual([
    [silent, ''],
    [second, 'baz'],
    [first, 'bar'],
  ]);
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
      asides: [],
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

test('a side chat reaches you only while it waits for you', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const entryId = (await entries(headers, id)).at(-1)!.id;

  await call(headers, 'POST', `/conversations/${id}/read`);

  script(
    toolCall('ask_user', { options: ['bar', 'baz'], question: 'foo' }, 'one'),
    fauxAssistantMessage('qux')
  );

  const { body: side } = await call(
    headers,
    'POST',
    `/conversations/${id}/branches`,
    { content: 'bar', entryId, kind: 'side' }
  );

  await untilAsked(headers, side.id, 'one');

  const waiting = await call(headers, 'GET', '/conversations/unread');

  await answer(headers, side.id, 'one', 'baz');
  await settle(side.id);

  const finished = await call(headers, 'GET', '/conversations/unread');

  const chat = { id: side.id, projectId: null, title: 'foo' };

  expect([waiting.body, finished.body]).toEqual([
    {
      asides: [],
      chats: [],
      messages: [],
      runs: [],
      waiting: [
        {
          ...chat,
          ask: {
            callId: 'one',
            kind: 'question',
            options: ['bar', 'baz'],
            question: 'foo',
          },
        },
      ],
    },
    {
      asides: [
        {
          ...chat,
          failure: null,
          finishedAt: finished.body.asides[0]?.finishedAt,
          preview: 'qux',
          scheduled: false,
        },
      ],
      chats: [],
      messages: [],
      runs: [],
      waiting: [],
    },
  ]);
});
