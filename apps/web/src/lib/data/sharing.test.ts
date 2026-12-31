import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { loadedItems } from './paged-list';
import { useSharedChats } from './sharing';

test('shared chats load a page at a time, keep their identity between renders and are never pinned or in a project', async () => {
  const chat = {
    activity: 'idle',
    id: 2,
    owned: false,
    running: false,
    shared: true,
    title: 'foo',
    unread: false,
    waiting: false,
  };

  const older = { ...chat, id: 1 };

  stubFetch(({ pathname, searchParams }) => {
    if (pathname !== '/api/conversations/shared') {
      return Response.json({});
    }

    return Response.json(
      searchParams.get('cursor') === 'bar'
        ? { chats: [older], next: null }
        : { chats: [chat], next: 'bar' }
    );
  });

  const { rerender, result } = await renderHookWithQuery(useSharedChats);

  const items = () => loadedItems(result.current);

  const listed = (row: typeof chat) => ({
    ...row,
    pinned: false,
    projectId: null,
  });

  await expect.poll(items).toEqual([listed(chat)]);

  const [before] = items();

  await rerender();

  expect(items()[0]).toBe(before);

  const list = result.current;

  if (list.status === 'ready' && list.next.status !== 'none') {
    void list.next.load();
  }

  await expect.poll(items).toEqual([listed(chat), listed(older)]);
});
