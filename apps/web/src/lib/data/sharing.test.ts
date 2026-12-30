import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { useSharedChats } from './sharing';

test('shared chats keep their identity between renders and are never pinned or in a project', async () => {
  const chat = {
    activity: 'idle',
    id: 1,
    owned: false,
    running: false,
    shared: true,
    title: 'foo',
    unread: false,
    waiting: false,
  };

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/conversations/shared' ? { chats: [chat] } : {}
    )
  );

  const { rerender, result } = await renderHookWithQuery(useSharedChats);

  await expect
    .poll(() => result.current.data)
    .toEqual({ chats: [{ ...chat, pinned: false, projectId: null }] });

  const before = result.current.data?.chats[0];

  await rerender();

  expect(result.current.data?.chats[0]).toBe(before);
});
