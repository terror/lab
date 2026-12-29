import { renderHookWithQuery, sent, stubFetch } from '@/test/helpers';
import { useQuery } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { createQueryClient } from './query-client';
import {
  type TrashItem,
  emptyTrash,
  trashQueryOptions,
  useDeleteForever,
} from './trash';

test('emptying the trash forgets drafts of purged chats', async () => {
  stubFetch(() => Response.json({ chats: [1] }));

  window.localStorage.setItem('lab:foo:draft:1', '"foo"');
  window.localStorage.setItem('lab:foo:draft:2', '"bar"');

  await emptyTrash();

  expect([
    window.localStorage.getItem('lab:foo:draft:1'),
    window.localStorage.getItem('lab:foo:draft:2'),
  ]).toEqual([null, '"bar"']);
});

test('deleting two items reads the trash again only after both are gone', async () => {
  const items = [1, 2].map((id): TrashItem => ({
    deletedAt: '2026-01-02T00:00:00.000Z',
    id,
    kind: 'conversation',
    title: 'foo',
  }));

  const [first, second] = [
    Promise.withResolvers<Response>(),
    Promise.withResolvers<Response>(),
  ];

  const fetch = stubFetch(({ pathname }) => {
    switch (pathname) {
      case '/api/trash/conversation/1':
        return first.promise;
      case '/api/trash/conversation/2':
        return second.promise;
      default:
        return Response.json({ items });
    }
  });

  const client = createQueryClient();

  const { result } = await renderHookWithQuery(
    () => ({ remove: useDeleteForever(), trash: useQuery(trashQueryOptions) }),
    client
  );

  await expect.poll(() => result.current.trash.data).toEqual(items);

  const deletes = items.map((item) => result.current.remove.mutateAsync(item));

  await expect.poll(() => sent(fetch, 'DELETE').length).toBe(2);

  const reads = () => fetch.mock.calls.length - 2;

  first.resolve(Response.json({ chats: [] }));

  await deletes[0];

  const between = [reads(), client.getQueryData(trashQueryOptions.queryKey)];

  second.resolve(Response.json({ chats: [] }));

  await deletes[1];

  expect([between, reads()]).toEqual([[1, []], 2]);
});
