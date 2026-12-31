import { createQueryClient } from '@/lib/data/query-client';
import {
  fetchedPaths,
  listedChat,
  renderHookWithQuery,
  stubFetch,
} from '@/test/helpers';
import { expect, test } from 'vitest';

import { chatKeys, useConversations } from './conversations';
import { loadedItems } from './paged-list';

test('a list loads again only when a chat starts, gets a title or ends', async () => {
  const state = { active: new Array<object>(), activity: 'idle' };

  const fetch = stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/conversations/active'
        ? { chats: state.active }
        : {
            conversations: [
              { ...listedChat(1, 'foo'), activity: state.activity },
            ],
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

    return [lists(), chat?.activity];
  };

  const step = async (
    active: object[],
    expected: unknown[],
    activity = 'idle'
  ) => {
    Object.assign(state, { active, activity });

    await client.refetchQueries({ queryKey: [...chatKeys.lists, 'active'] });

    await expect.poll(row).toEqual(expected);
  };

  const chat = { id: 1, title: null, waiting: false };

  await expect.poll(row).toEqual([1, 'idle']);

  await step([], [1, 'idle']);
  await step([chat], [2, 'running']);
  await step([{ ...chat, waiting: true }], [2, 'waiting']);
  await step([{ ...chat, title: 'foo' }], [3, 'running']);
  await step([], [4, 'unread'], 'unread');
});
