import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, jest, spyOn, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, create, entries, raw, settle } from '../../test/client';
import { script } from '../../test/models';
import { auth } from '../account/auth';
import { harness } from '../core/harness';

test('closing the event stream right away stops the watch', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const conversation = await harness().conversation(id, BACKGROUND_CONTEXT);

  if (!conversation) {
    throw new Error('missing conversation');
  }

  const watch = await conversation.watch(BACKGROUND_CONTEXT);

  const stop = spyOn(watch, 'stop');

  spyOn(conversation, 'watch').mockImplementation(async () => {
    await Bun.sleep(50);

    return watch;
  });

  const original = harness().conversation.bind(harness());

  spyOn(harness(), 'conversation').mockImplementation(async (target, context) =>
    target === conversation.id ? conversation : original(target, context)
  );

  const response = await raw(headers, `/conversations/${id}/events`);

  await response.body?.cancel();

  for (
    let attempt = 0;
    attempt < 50 && stop.mock.calls.length === 0;
    attempt++
  ) {
    await Bun.sleep(10);
  }

  expect(stop).toHaveBeenCalledTimes(1);
});

async function follow(headers: Headers, id: number) {
  const response = await raw(headers, `/conversations/${id}/events`);

  const reader = response.body?.getReader();

  if (!reader) {
    throw new Error('missing event stream');
  }

  await reader.read();

  return reader;
}

async function ended(reader: Awaited<ReturnType<typeof follow>>) {
  for (;;) {
    const next = await Promise.race([reader.read(), Bun.sleep(500)]);

    if (!next) {
      return false;
    }

    if (next.done) {
      return true;
    }
  }
}

test('opening more than 20 event streams closes the oldest', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const oldest = await follow(headers, id);

  const next = await follow(headers, id);

  const rest = [];

  for (let index = 0; index < 19; index++) {
    rest.push(await follow(headers, id));
  }

  const closed = [await ended(oldest), await ended(next)];

  await Promise.all([oldest, next, ...rest].map((reader) => reader.cancel()));

  expect(closed).toEqual([true, false]);
});

async function watched(
  end: (headers: Headers, id: number) => Promise<unknown>
) {
  const headers = await signIn();

  const id = await create(headers);

  jest.useFakeTimers();

  const reader = await follow(headers, id);

  await end(headers, id);

  jest.advanceTimersByTime(25_000);

  jest.useRealTimers();

  const closed = await ended(reader);

  await reader.cancel();

  return closed;
}

test('event streams close once their session ends or their chat is trashed', async () => {
  expect({
    kept: await watched(async () => undefined),
    signedOut: await watched((headers) => auth.api.signOut({ headers })),
    trashed: await watched((headers, id) =>
      call(headers, 'DELETE', `/conversations/${id}`)
    ),
  }).toEqual({ kept: false, signedOut: true, trashed: true });
});

test('files you send are not streamed back to you', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const reader = await follow(headers, id);

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    attachments: [
      { data: 'Zm9v', mimeType: 'image/png', name: 'foo', type: 'image' },
      { name: 'baz', text: 'quux', type: 'file' },
    ],
    content: 'bar',
  });

  await settle(id);

  const decoder = new TextDecoder();

  const read = async (seen: string): Promise<string> =>
    seen.includes('"stopReason"')
      ? seen
      : read(seen + decoder.decode((await reader.read()).value));

  const streamed = await read('');

  await reader.cancel();

  const entry = streamed
    .split('\n')
    .find((line) => line.includes('"entries"') && line.includes('"image"'));

  expect(
    ['"data":""', '"name":"baz"', 'Zm9v', 'quux'].map((part) =>
      entry?.includes(part)
    )
  ).toEqual([true, true, false, false]);
});

test('files waiting behind an answer are not sent back to you', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const answering = Promise.withResolvers<void>();

  script(async () => {
    await answering.promise;

    return fauxAssistantMessage('foo');
  });

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'foo',
  });

  const reader = await follow(headers, id);

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    attachments: [{ name: 'baz', text: 'quux', type: 'file' }],
    content: 'bar',
  });

  const decoder = new TextDecoder();

  const read = async (seen: string): Promise<string> =>
    seen.includes('"name":"baz"')
      ? seen
      : read(seen + decoder.decode((await reader.read()).value));

  const streamed = await read('');

  await reader.cancel();

  const { body } = await call(headers, 'GET', `/conversations/${id}/view`);

  answering.resolve();

  await settle(id);

  expect([streamed.includes('quux'), body.view.docs['pi.inbox'].items]).toEqual(
    [
      false,
      [
        {
          content: 'bar',
          entry: {
            data: { files: [{ name: 'baz', type: 'file' }], text: 'bar' },
            kind: 'lab.message',
          },
          id: expect.any(Number),
          mode: 'followUp',
        },
      ],
    ]
  );
});

test('the system prompt stays on the server', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const { body } = await call(headers, 'GET', `/conversations/${id}/view`);

  expect(
    body.view.entries
      .filter(({ kind }: { kind: string }) => kind === 'pi.system')
      .map(({ model }: { model: unknown }) => model)
  ).toEqual([[{ content: '', role: 'system', timestamp: expect.any(Number) }]]);
});

test('a stream opened from an entry starts with that entry and what follows it', async () => {
  const headers = await signIn();

  const id = await create(headers);

  const [first, ...rest] = await entries(headers, id);

  const response = await raw(
    headers,
    `/conversations/${id}/events?from=${rest[0]?.id}`
  );

  const reader = response.body?.getReader();

  const opening = new TextDecoder().decode((await reader?.read())?.value);

  await reader?.cancel();

  expect(JSON.parse(opening.split('data: ')[1] ?? '')).toEqual({
    before: first?.id,
    conversation: expect.objectContaining({ id }),
    docs: expect.any(Object),
    entries: rest,
  });
});
