import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { contentText, fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, chat, create, idle, settle } from '../../test/client';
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

  const { body } = await call(
    headers,
    'GET',
    `/conversations/${id}/entries?order=ascending`
  );

  const kinds = await db
    .select({ kind: schema.usageEvent.kind, model: schema.usageEvent.model })
    .from(schema.usageEvent)
    .where(eq(schema.usageEvent.conversationId, id));

  expect({
    compacted: compacted.status,
    entries: body.items
      .filter(({ kind }: { kind: string }) => kind === 'pi.compaction')
      .map(({ kind }: { kind: string }) => kind),
    usage: kinds.filter(({ kind }) => kind === 'compaction'),
  }).toEqual({
    compacted: 202,
    entries: ['pi.compaction'],
    usage: [{ kind: 'compaction', model: 'anthropic/claude-haiku-5.5' }],
  });
});

test('a summary that was cut off is written again by the chat’s own model', async () => {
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

  const { body } = await call(
    headers,
    'GET',
    `/conversations/${id}/entries?order=ascending`
  );

  expect({
    kept: JSON.stringify(
      body.items.filter(
        ({ kind }: { kind: string }) => kind === 'pi.compaction'
      )
    ).includes('qux'),
    transcript: contentText(
      complete.mock.calls[0]?.[1].messages[0]?.content ?? '',
      ''
    ),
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
  });

  complete.mockRestore();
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

  const stopped = call(headers, 'POST', `/conversations/${id}/abort`);

  expect({
    aborted: await Promise.race([
      stopped.then(() => signal?.aborted),
      Bun.sleep(1_000).then(() => 'still running'),
    ]),
  }).toEqual({ aborted: true });
});
