import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, chat, settle } from '../../test/client';
import { script } from '../../test/models';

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

  const retried = await call(headers, 'POST', `/conversations/${id}/retry`, {});

  await asked.promise;

  const again = await call(headers, 'POST', `/conversations/${id}/retry`, {});

  answered.resolve();

  await settle(id);

  const { body } = await call(headers, 'GET', `/conversations/${id}/entries`);

  expect({
    again,
    retried: retried.status,
    texts: body.items.flatMap(
      ({ model }: { model?: { content: unknown; role: string }[] }) =>
        model?.map(({ content, role }) => [role, content]) ?? []
    ),
  }).toEqual({
    again: { body: { error: 'Lab is already answering' }, status: 409 },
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
        finishedAt: new Date(timestamp).toISOString(),
        id,
        preview: 'baz',
        scheduled: false,
        title: 'foo',
      },
    ],
  ]);
});
