import { chatKeys } from '@/lib/data/conversations';
import { createQueryClient } from '@/lib/data/query-client';
import { renderHookWithQuery, sent, stubFetch } from '@/test/helpers';
import { type FollowUp, defaultPreferences } from '@lab/protocol/preferences';
import { expect, test } from 'vitest';

import { useChatComposer } from './chat-composer';

const file = { name: 'foo', text: 'bar', type: 'file' as const };

function open(id: number, client = createQueryClient()) {
  return renderHookWithQuery(() => useChatComposer(id), client);
}

async function kept(id: number) {
  const { result, unmount } = await open(id);

  const { attachments, quotes, skill } = result.current.composer;

  await unmount();

  return { attachments, quotes, skill };
}

async function leaveSending(status: number) {
  const answer = Promise.withResolvers<Response>();

  stubFetch(async () => (await answer.promise).clone());

  const client = createQueryClient();

  const { result, unmount } = await open(1, client);

  const { composer, send } = result.current;

  composer.onAttachmentsChange([file]);
  composer.onQuotesChange(['baz']);
  composer.onSkillChange('bob');

  await expect.poll(() => result.current.composer.quotes).toEqual(['baz']);

  send({ attachments: [file], content: 'qux', quotes: ['baz'], skill: 'bob' });

  await unmount();

  const away = [await kept(1), await kept(2)];

  answer.resolve(Response.json({ error: 'foo' }, { status }));

  await expect.poll(() => client.isMutating()).toBe(0);

  return [...away, await kept(1)];
}

test('files, quotes and a skill stay with their chat until they are sent', async () => {
  const unsent = { attachments: [file], quotes: ['baz'], skill: 'bob' };
  const nothing = { attachments: [], quotes: [], skill: undefined };

  expect([await leaveSending(500), await leaveSending(200)]).toEqual([
    [unsent, nothing, unsent],
    [unsent, nothing, nothing],
  ]);
});

test('a message still being sent shows as sending after coming back', async () => {
  const answer = Promise.withResolvers<Response>();

  stubFetch(() => answer.promise);

  const client = createQueryClient();

  const first = await renderHookWithQuery(() => useChatComposer(6), client);

  first.result.current.send({ attachments: [], content: 'foo', quotes: [] });

  await first.unmount();

  const { result } = await renderHookWithQuery(
    () => useChatComposer(6),
    client
  );

  expect(result.current.composer.submitting).toBe(true);

  answer.resolve(Response.json({}));

  await expect.poll(() => result.current.composer.submitting).toBe(false);
});

test('a message is the same request until it arrives, changes or is stopped', async () => {
  const statuses = [500, 200, 500, 500, 200, 502, 502, 200];

  const fetch = stubFetch(({ pathname }) =>
    pathname.endsWith('/messages')
      ? Response.json({}, { status: statuses.shift() })
      : Response.json({ withdrawn: [] })
  );

  const client = createQueryClient();

  const { result } = await renderHookWithQuery(
    () => useChatComposer(3),
    client
  );

  const requests = () =>
    sent(fetch, 'POST').flatMap(([, path, body]) =>
      path === '/api/conversations/3/messages' && typeof body === 'string'
        ? [JSON.parse(body).requestId]
        : []
    );

  const send = async (content: string) => {
    const before = requests().length;

    result.current.send({ attachments: [file], content, quotes: [] });

    await expect.poll(() => requests().length).toBe(before + 1);
    await expect.poll(() => client.isMutating()).toBe(0);
  };

  await send('foo');
  await send('foo');
  await send('foo');
  await send('bar');

  result.current.composer.onStop();

  await expect.poll(() => sent(fetch, 'POST').length).toBe(5);
  await expect.poll(() => client.isMutating()).toBe(0);

  await send('bar');

  result.current.composer.onDraftChange('foo');

  await send('foo');
  await send('foo');

  result.current.composer.onDraftChange('');

  await send('foo');

  const ids = requests();

  expect(ids.map((id) => ids.indexOf(id))).toEqual([0, 0, 2, 3, 4, 5, 5, 7]);
});

async function steered(followUp: FollowUp) {
  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/preferences'
        ? { preferences: { ...defaultPreferences, followUp } }
        : {}
    )
  );

  const client = createQueryClient();

  const { result, unmount } = await renderHookWithQuery(
    () => useChatComposer(4),
    client
  );

  await expect.poll(() => client.isFetching()).toBe(0);

  result.current.send({ attachments: [], content: 'foo', quotes: [] });

  await expect.poll(() => sent(fetch, 'POST').length).toBe(1);

  const steers = sent(fetch, 'POST').map(
    ([, , body]) => typeof body === 'string' && JSON.parse(body).steer
  );

  await unmount();

  fetch.mockRestore();

  return steers;
}

test('messages steer or queue as set in settings', async () => {
  expect([await steered('steer'), await steered('queue')]).toEqual([
    [true],
    [false],
  ]);
});

test('sending refreshes the lists and its own chat, not apps and documents', async () => {
  stubFetch(() => Response.json({}));

  const client = createQueryClient();

  const { result } = await renderHookWithQuery(
    () => useChatComposer(5),
    client
  );

  const keys = [
    [...chatKeys.lists, 'foo'],
    chatKeys.summary(5),
    chatKeys.summary(6),
    [...chatKeys.artifacts, 5, 'foo'],
    [...chatKeys.documents, 5],
  ];

  for (const key of keys) {
    client.setQueryData(key, 'bar');
  }

  result.current.send({ attachments: [], content: 'foo', quotes: [] });

  await expect
    .poll(() => keys.map((key) => client.getQueryState(key)?.isInvalidated))
    .toEqual([true, true, false, false, false]);
});
