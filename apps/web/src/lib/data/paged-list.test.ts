import { renderHookWithQuery } from '@/test/helpers';
import { useInfiniteQuery } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';

import { pagedList } from './paged-list';

const ready = (status: 'failed' | 'idle') => ({
  items: ['foo'],
  next: { load: expect.any(Function), status },
  status: 'ready',
});

test('only a next page that couldn’t load counts as failed', async () => {
  const queryFn = vi
    .fn<() => Promise<string>>()
    .mockResolvedValueOnce('foo')
    .mockRejectedValue(new Error('bar'));

  const { result } = await renderHookWithQuery(() => {
    const query = useInfiniteQuery({
      getNextPageParam: () => 1,
      initialPageParam: 0,
      queryFn,
      queryKey: ['foo'],
      retry: false,
      select: ({ pages }) => pages,
    });

    return { broke: query.isError, list: pagedList(query), query };
  });

  await expect.poll(() => result.current.list).toEqual(ready('idle'));

  await result.current.query.refetch();

  await expect.poll(() => result.current.broke).toBe(true);

  expect(result.current.list).toEqual(ready('idle'));

  await result.current.query.fetchNextPage();

  await expect.poll(() => result.current.list).toEqual(ready('failed'));
});
