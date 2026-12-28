import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  branch,
  call,
  chat,
  entries,
  settle,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';

test('other chats can be searched and read only when allowed', async () => {
  const headers = await signIn();

  const earlier = await chat(headers, { content: 'zebracorn plans' });

  await settle();

  await call(headers, 'PATCH', '/memory', { referenceChats: true });

  script(
    toolCall('chat_search', { query: 'zebracorn quux' }),
    toolCall('chat_read', { id: earlier }),
    fauxAssistantMessage('bar')
  );

  const allowed = await chat(headers, { content: 'baz' });

  await call(headers, 'PATCH', '/memory', { referenceChats: false });

  script(
    toolCall('chat_search', { query: 'zebracorn' }),
    fauxAssistantMessage('bar')
  );

  const blocked = await chat(headers, { content: 'baz' });

  const [searched = '', read = ''] = await toolOutputs(headers, allowed);

  expect({
    blocked: await toolOutputs(headers, blocked),
    read,
    searched: searched.replace(/\(\d{4}-\d{2}-\d{2}\)/, '(date)'),
  }).toEqual({
    blocked: [
      'Referencing other chats is turned off. The user can turn it on in Settings → Memory.',
    ],
    read: 'foo\n\nuser: zebracorn plans\n\nassistant: foo',
    searched: `[${earlier}] foo (date): **zebracorn** plans`,
  });
});

test('Lab leaves shared chats out when it looks through your chats', async () => {
  const headers = await signIn();

  const member = await call(await signIn(), 'GET', '/auth/get-session');

  await call(headers, 'PATCH', '/memory', { referenceChats: true });

  const shared = await chat(headers, {
    content: 'zebra',
    people: [member.body.user.id],
  });

  script(
    toolCall('chat_search', { query: 'zebra' }),
    toolCall('chat_read', { id: shared }),
    fauxAssistantMessage('bar')
  );

  expect(
    await toolOutputs(headers, await chat(headers, { content: 'foo' }))
  ).toEqual(['No matching chats.', `No chat has the id ${shared}.`]);
});

test('chats are found by the days they were active in the user’s timezone', async () => {
  const headers = await signIn();

  await call(headers, 'PATCH', '/memory', { referenceChats: true });

  await call(headers, 'PUT', '/schedules/timezone', {
    timezone: 'America/New_York',
  });

  const active = async (content: string, createdAt: string) => {
    const id = await chat(headers, { content });

    await db
      .update(schema.messageText)
      .set({ createdAt: new Date(createdAt) })
      .where(eq(schema.messageText.conversationId, id));

    return id;
  };

  const late = await active('zebra', '2026-01-03T03:00:00Z');
  const early = await active('bar', '2026-01-02T12:00:00Z');

  await active('zebra', '2026-01-03T06:00:00Z');

  script(
    toolCall('chat_search', { after: '2026-01-02', before: '2026-01-02' }),
    toolCall('chat_search', { before: '2026-01-02', query: 'zebra' }),
    toolCall('chat_search', { after: 'foo' }),
    fauxAssistantMessage('baz')
  );

  expect(
    await toolOutputs(headers, await chat(headers, { content: 'qux' }))
  ).toEqual([
    `[${late}] foo (2026-01-02): zebra\n[${early}] foo (2026-01-02): bar`,
    `[${late}] foo (2026-01-02): **zebra**`,
    'Write dates like 2026-01-31.',
  ]);
});

test('a branched chat is read and listed with the messages it shares', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  await settle(id);

  const items = await entries(headers, id);

  const edited = await branch(headers, id, {
    content: 'baz',
    entryId: items.findLast(({ kind }) => kind === 'lab.message')!.id,
    kind: 'edit',
  });

  await db
    .update(schema.messageText)
    .set({ createdAt: new Date('2026-01-02') })
    .where(eq(schema.messageText.conversationId, id));

  await call(headers, 'DELETE', `/conversations/${id}`);

  await call(headers, 'PATCH', '/memory', { referenceChats: true });

  script(
    toolCall('chat_read', { id: edited }),
    toolCall('chat_search', { after: '2026-01-02', before: '2026-01-02' }),
    fauxAssistantMessage('qux')
  );

  const reader = await chat(headers, { content: 'quux' });

  expect(await toolOutputs(headers, reader)).toEqual([
    'foo\n\nuser: foo\n\nassistant: foo\n\nuser: baz\n\nassistant: foo',
    `[${edited}] foo (2026-01-02): foo`,
  ]);
});

test('a chat search says when it leaves chats out', async () => {
  const headers = await signIn();

  await call(headers, 'PATCH', '/memory', { referenceChats: true });

  await Promise.all(
    Array.from({ length: 9 }, () => chat(headers, { content: 'bar' }))
  );

  script(
    toolCall('chat_search', { query: 'bar' }),
    fauxAssistantMessage('baz')
  );

  const [output] = await toolOutputs(
    headers,
    await chat(headers, { content: 'qux' })
  );

  const lines = output?.split('\n') ?? [];

  expect([lines.length, lines.at(-1)]).toEqual([
    10,
    '[Only the best 8 are listed. Pass after or before to find others.]',
  ]);
});
