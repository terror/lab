import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { AgentDoc } from '@earendil-works/pi-durable';
import { schema } from '@lab/db';
import { expect, setSystemTime, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn } from '../../test/auth';
import { call, chat, settle } from '../../test/client';
import { script } from '../../test/models';
import { db } from '../core/db';
import { harness } from '../core/harness';

test('a chat that got no answer is answered in place', async () => {
  const headers = await signIn();

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const id = await chat(headers, { content: 'bar' });

  const asked = Promise.withResolvers<void>();
  const answered = Promise.withResolvers<void>();

  script(async () => {
    asked.resolve();

    await answered.promise;

    return fauxAssistantMessage('baz');
  });

  const retried = await call(headers, 'POST', `/conversations/${id}/retry`, {
    model: {
      id: 'anthropic/claude-haiku-5.5',
      provider: 'vercel-ai-gateway',
    },
  });

  await asked.promise;

  const again = await call(headers, 'POST', `/conversations/${id}/retry`, {
    model: {
      id: 'alibaba/qwen3-coder',
      provider: 'vercel-ai-gateway',
    },
  });

  answered.resolve();

  await settle(id);

  const { body } = await call(headers, 'GET', `/conversations/${id}/entries`);

  const agent = await harness().snapshot(AgentDoc, id, BACKGROUND_CONTEXT);

  expect({
    again,
    answeredBy: body.items[0].model[0].model,
    model: agent?.model,
    retried: retried.status,
    texts: body.items.flatMap(
      ({ model }: { model?: { content: unknown; role: string }[] }) =>
        model?.map(({ content, role }) => [role, content]) ?? []
    ),
  }).toEqual({
    again: { body: { error: 'Lab is already answering' }, status: 409 },
    answeredBy: 'anthropic/claude-haiku-5.5',
    model: {
      modelId: 'anthropic/claude-haiku-5.5',
      provider: 'vercel-ai-gateway',
    },
    retried: 202,
    texts: [
      ['assistant', [{ text: 'baz', type: 'text' }]],
      ['assistant', [{ text: '', type: 'text' }]],
      ['system', ''],
      ['user', 'bar'],
    ],
  });
});

test('a retried answer is unread, and finished when it arrived', async () => {
  const headers = await signIn();

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const id = await chat(headers, { content: 'bar' });

  await call(headers, 'POST', `/conversations/${id}/read`);

  const read = (await call(headers, 'GET', '/conversations/unread')).body.chats;

  const timestamp = Date.now() + 60_000;

  script(fauxAssistantMessage('baz', { timestamp }));

  await call(headers, 'POST', `/conversations/${id}/retry`, {});

  await settle(id);

  expect([
    read,
    (await call(headers, 'GET', '/conversations/unread')).body.chats,
  ]).toEqual([
    [],
    [
      {
        failure: null,
        finishedAt: new Date(timestamp).toISOString(),
        id,
        preview: 'baz',
        projectId: null,
        scheduled: false,
        title: 'foo',
      },
    ],
  ]);
});

test('a retried answer on an old chat is unread, and finished when it arrived', async () => {
  const headers = await signIn();

  script(
    fauxAssistantMessage('', { errorMessage: 'foo', stopReason: 'error' })
  );

  const id = await chat(headers, { content: 'bar' });

  await call(headers, 'POST', `/conversations/${id}/read`);

  await db
    .update(schema.conversation)
    .set({ lastMessageAt: new Date(0) })
    .where(eq(schema.conversation.id, id));

  const read = (await call(headers, 'GET', '/conversations/unread')).body.chats;

  const timestamp = Date.now() + 60_000;

  script(fauxAssistantMessage('baz', { timestamp }));

  await call(headers, 'POST', `/conversations/${id}/retry`, {});

  await settle(id);

  expect([
    read,
    (await call(headers, 'GET', '/conversations/unread')).body.chats,
  ]).toEqual([
    [],
    [
      {
        failure: null,
        finishedAt: new Date(timestamp).toISOString(),
        id,
        preview: 'baz',
        projectId: null,
        scheduled: false,
        title: 'foo',
      },
    ],
  ]);
});

test('a chat whose latest answer failed says why and when', async () => {
  const headers = await signIn();

  const id = await chat(headers, { content: 'foo' });

  await settle(id);

  script(
    fauxAssistantMessage('', { errorMessage: '404', stopReason: 'error' })
  );

  const sentAt = new Date();

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'baz',
  });

  await settle(id);

  const [unread] = (await call(headers, 'GET', '/conversations/unread')).body
    .chats;

  expect([
    unread.failure,
    new Date(unread.finishedAt).getTime() >= sentAt.getTime(),
  ]).toEqual(['missing_model', true]);
});

test('a provider that is down for a while still gets to answer', async () => {
  const headers = await signIn();

  const { setTimeout: wait } = globalThis;

  spyOn(globalThis, 'setTimeout').mockImplementation(((
    run: () => void,
    delay = 0
  ) => {
    if (delay < 1_000 || delay > 60_000) {
      return wait(run, delay);
    }

    return wait(() => {
      setSystemTime(Date.now() + delay);
      run();
    });
  }) as typeof setTimeout);

  const down = fauxAssistantMessage('', {
    errorMessage: '503',
    stopReason: 'error',
  });

  script(...Array.from({ length: 6 }, () => down), fauxAssistantMessage('baz'));

  try {
    const id = await chat(headers, { content: 'bar' });

    const { body } = await call(headers, 'GET', `/conversations/${id}/entries`);

    expect(body.items[0].model[0].content).toEqual([
      { text: 'baz', type: 'text' },
    ]);
  } finally {
    setSystemTime();
  }
});
