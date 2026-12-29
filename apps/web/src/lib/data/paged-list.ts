import type { UseInfiniteQueryResult } from '@tanstack/react-query';

export type NextPage<T> =
  | { status: 'none' }
  | { load: () => Promise<T[]>; status: 'failed' | 'idle' | 'loading' };

export type PagedList<T> =
  | { status: 'loading' }
  | { retry: () => Promise<unknown>; status: 'failed' }
  | { items: T[]; next: NextPage<T>; status: 'ready' };

function pageStatus({
  isFetchNextPageError,
  isFetchingNextPage,
}: UseInfiniteQueryResult) {
  if (isFetchNextPageError) {
    return 'failed';
  }

  return isFetchingNextPage ? 'loading' : 'idle';
}

export function pagedList<T>(query: UseInfiniteQueryResult<T[]>): PagedList<T> {
  if (query.isPending) {
    return { status: 'loading' };
  }

  if (query.isLoadingError) {
    return { retry: () => query.refetch(), status: 'failed' };
  }

  const { data: items } = query;

  if (!query.hasNextPage) {
    return { items, next: { status: 'none' }, status: 'ready' };
  }

  return {
    items,
    next: {
      load: async () => (await query.fetchNextPage()).data ?? items,
      status: pageStatus(query),
    },
    status: 'ready',
  };
}

export function loadedItems<T>(list: PagedList<T>) {
  return list.status === 'ready' ? list.items : [];
}
