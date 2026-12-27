import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { contentText, fauxAssistantMessage } from '@earendil-works/pi-ai';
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
