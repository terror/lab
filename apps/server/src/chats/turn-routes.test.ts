import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import {
  type AssistantMessage,
  type Message,
  contentText,
  fauxAssistantMessage,
} from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, setSystemTime, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import {
  call,
  chat,
  create,
  entries,
  idle,
  settle,
  stopsQuickly,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { harness } from '../core/harness';
import { models } from '../models/models';

test('messages are added to the transcript', async () => {
  const headers = await signIn();

  const id = await create(headers);

  expect(
    await call(headers, 'POST', `/conversations/${id}/messages`, {
      content: 'bar',
    })
  ).toEqual({ body: { id: expect.any(Number) }, status: 202 });

  await idle(id);

  const items = await entries(headers, id);

  expect(
    items.flatMap(({ kind, data }) =>
      kind === 'lab.message' ? [(data as { text: string }).text] : []
    )
  ).toEqual(['foo', 'bar']);
});

test('a message sent twice with the same request is added once', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const message = { content: 'bar', requestId: crypto.randomUUID() };

  const send = () =>
    call(headers, 'POST', `/conversations/${id}/messages`, message);

  const first = await send();

  expect(await send()).toEqual(first);

  await idle(id);

  expect(
    (await entries(headers, id)).filter(({ kind }) => kind === 'lab.message')
      .length
  ).toBe(2);
});

test('messages can steer the running answer', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const sent: unknown[] = [];

  const heard: string[][] = [];

  function hear(answer: AssistantMessage) {
    return ({ messages }: { messages: Message[] }) => {
      heard.push(
        messages.flatMap(({ content, role }) =>
          role === 'user' ? [contentText(content, '')] : []
        )
      );

      return answer;
    };
  }

  script(
    async () => {
      sent.push(
        await call(headers, 'POST', `/conversations/${id}/messages`, {
          content: 'baz',
          steer: true,
        })
      );

      return toolCall('schedule_list', {});
    },
    hear(fauxAssistantMessage('qux'))
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  await settle(id);

  expect({ heard, sent }).toEqual({
    heard: [
      [
        expect.stringContaining('foo'),
        expect.stringContaining('bar'),
        expect.stringContaining('baz'),
      ],
    ],
    sent: [{ body: { id: expect.any(Number) }, status: 202 }],
  });
});

test('a message that was already sent can’t be canceled', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const { body } = await call(
    headers,
    'POST',
    `/conversations/${id}/messages`,
    {
      content: 'bar',
    }
  );

  await idle(id);

  expect(
    await call(headers, 'DELETE', `/conversations/${id}/submissions/${body.id}`)
  ).toEqual({ body: { error: 'Message was already sent' }, status: 409 });

  expect(
    await call(headers, 'DELETE', `/conversations/${id}/submissions/999999`)
  ).toEqual({ body: { error: 'Message not found' }, status: 404 });
});

test('a chat can be compacted with the helper model', async () => {
  const headers = await signIn();

  const id = await create(headers);

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  await idle(id);

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.configure(
    { compaction: { keepRecentTokens: 1 } },
    BACKGROUND_CONTEXT
  );

  const compacted = await call(headers, 'POST', `/conversations/${id}/compact`);

  await settle(id);

  const items = await entries(headers, id);

  const kinds = await db
    .select({ kind: schema.usageEvent.kind, model: schema.usageEvent.model })
    .from(schema.usageEvent)
    .where(eq(schema.usageEvent.conversationId, id));

  expect({
    compacted: compacted.status,
    entries: items
      .filter(({ kind }) => kind === 'pi.compaction')
      .map(({ kind }) => kind),
    usage: kinds.filter(({ kind }) => kind === 'compaction'),
  }).toEqual({
    compacted: 202,
    entries: ['pi.compaction'],
    usage: [{ kind: 'compaction', model: 'anthropic/claude-haiku-5.5' }],
  });
});

test('a summary that was cut off is written again by the chat’s own model', async () => {
  setSystemTime(new Date());

  const headers = await signIn();

  script(
    toolCall('chat_search', { query: 'foo' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'foo' });

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.configure(
    { compaction: { keepRecentTokens: 1 } },
    BACKGROUND_CONTEXT
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await idle(id);

  const complete = spyOn(models, 'completeSimple').mockResolvedValueOnce(
    fauxAssistantMessage('qux', { stopReason: 'length' })
  );

  await call(headers, 'POST', `/conversations/${id}/compact`);

  await settle(id);

  const items = await entries(headers, id);

  const usage = await db
    .select({ kind: schema.usageEvent.kind, model: schema.usageEvent.model })
    .from(schema.usageEvent)
    .where(eq(schema.usageEvent.conversationId, id))
    .orderBy(schema.usageEvent.model);

  expect({
    kept: JSON.stringify(
      items.filter(({ kind }) => kind === 'pi.compaction')
    ).includes('qux'),
    transcript: contentText(
      complete.mock.calls[0]?.[1].messages[0]?.content ?? '',
      ''
    ),
    usage: usage.filter(({ kind }) => kind === 'compaction'),
  }).toEqual({
    kept: false,
    transcript: [
      'user: foo',
      'system: ',
      'assistant: [called chat_search with {"query":"foo"}]',
      'tool chat_search: Referencing other chats is turned off. The user can turn it on in Settings → Memory.',
      'assistant: bar',
      'user: baz',
    ].join('\n\n'),
    usage: [
      { kind: 'compaction', model: 'anthropic/claude-sonnet-5.5' },
      { kind: 'compaction', model: 'faux-1' },
    ],
  });
});

test('stopping a chat cancels its compaction', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  await conversation?.configure(
    { compaction: { keepRecentTokens: 1 } },
    BACKGROUND_CONTEXT
  );

  const started = Promise.withResolvers<AbortSignal | undefined>();

  spyOn(models, 'completeSimple').mockImplementation(
    (_model, _context, options) => {
      started.resolve(options?.signal);

      return new Promise((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () =>
          reject(options.signal?.reason)
        );
      });
    }
  );

  await call(headers, 'POST', `/conversations/${id}/compact`);

  const signal = await started.promise;

  await stopsQuickly(headers, id);

  expect(signal?.aborted).toBe(true);
});
