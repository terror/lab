import { createQueryClient } from '@/lib/data/query-client';
import {
  fetchedPaths,
  listedChat,
  renderHookWithQuery,
  stubFetch,
} from '@/test/helpers';
import { expect, test } from 'vitest';

import { useConversations } from './conversations';
import { loadedItems } from './paged-list';

test('a list loads again only when a chat starts, gets a title or ends', async () => {
  const state = { active: new Array<object>(), unread: false };

  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/conversations/active'
        ? { chats: state.active }
        : {
            conversations: [{ ...listedChat(1, 'foo'), unread: state.unread }],
            next: null,
          }
    )
  );

  const client = createQueryClient();

  const { result } = await renderHookWithQuery(
    () => loadedItems(useConversations()),
    client
  );

  const lists = () =>
    fetchedPaths(fetch).filter((path) => path.includes('filter=recent')).length;

  const row = () => {
    const [chat] = result.current;

    return [lists(), chat?.running, chat?.unread, chat?.waiting];
  };

  const step = async (
    active: object[],
    expected: unknown[],
    unread = false
  ) => {
    Object.assign(state, { active, unread });

    await client.refetchQueries({ queryKey: ['conversations', 'active'] });

    await expect.poll(row).toEqual(expected);
  };

  const chat = { id: 1, title: null, waiting: false };

  await expect.poll(row).toEqual([1, false, false, false]);

  await step([], [1, false, false, false]);
  await step([chat], [2, true, false, false]);
  await step([{ ...chat, waiting: true }], [2, true, false, true]);
  await step([{ ...chat, title: 'foo' }], [3, true, false, false]);
  await step([], [4, false, true, false], true);
});
