import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  answer,
  call,
  create,
  entries,
  listed,
  pretendRunning,
  settle,
  untilAsked,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { conversationOwner } from '../core/records';
import { FIRST_WORKSPACE } from '../core/workspaces';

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

  const ownerId = (await conversationOwner(id)) ?? '';

  await db.insert(schema.scheduledTask).values({
    conversationId: id,
    cron: '0 9 * * *',
    description: 'foo',
    ownerId,
    prompt: 'foo',
    timezone: 'UTC',
    title: 'foo',
    workspaceId: FIRST_WORKSPACE,
  });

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
