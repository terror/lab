import { readDataUrl } from '@/lib/data-url';
import { libraryKinds } from '@lab/protocol/details';
import { LIBRARY_IMAGE } from '@lab/protocol/images';
import { imageTypes } from '@lab/protocol/schemas';
import {
  infiniteQueryOptions,
  keepPreviousData,
  type QueryClient,
  queryOptions,
  useInfiniteQuery,
  useQueries,
  useQuery,
} from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { useEffect, useState } from 'react';
import { z } from 'zod';

import { artifactApi } from './artifact-api';
import { call, client } from './client';
import { pagedList } from './paged-list';
import { loadOnce, readySoon } from './ready';

export const libraryQueryKey = ['library'];

export type LibraryItem = InferResponseType<
  typeof client.library.$get,
  200
>['items'][number];

export type LibraryApp = InferResponseType<
  typeof client.library.apps.$get,
  200
>['apps'][number];

export type LibraryKind = LibraryItem['kind'];

export function isBinary({ size }: LibraryItem, text: string) {
  return text === '' && size > 0;
}

export const librarySearchSchema = z.object({
  filter: z
    .enum(['app', ...libraryKinds])
    .optional()
    .catch(undefined),
  item: z.number().int().positive().optional().catch(undefined),
  q: z.coerce.string().optional().catch(undefined),
});

export function libraryItemUrl(id: number, download = false, chat?: number) {
  return client.library[':id'].$url({
    param: { id: String(id) },
    query: {
      ...(download && { download: '1' }),
      ...(chat !== undefined && { chat: String(chat) }),
    },
  }).href;
}

export function libraryOriginalUrl(id: number) {
  return client.library[':id'].original.$url({ param: { id: String(id) } })
    .href;
}

export function libraryThumbnailUrl(id: number) {
  return client.library[':id'].thumbnail.$url({ param: { id: String(id) } })
    .href;
}

export function libraryQueryOptions(
  kind: LibraryKind | undefined,
  search: string | undefined
) {
  return infiniteQueryOptions({
    queryKey: [...libraryQueryKey, kind, search],
    queryFn: ({ pageParam, signal }) =>
      call(
        client.library.$get(
          { query: { cursor: pageParam, kind, search } },
          { init: { signal } }
        )
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ next }) => next ?? undefined,
    placeholderData: keepPreviousData,
    select: ({ pages }) => pages.flatMap(({ items }) => items),
  });
}

export function libraryAppsQueryOptions(search: string) {
  return queryOptions({
    queryKey: [...libraryQueryKey, 'apps', search],
    queryFn: ({ signal }) =>
      call(
        client.library.apps.$get(
          { query: { search: search || undefined } },
          { init: { signal } }
        )
      ),
  });
}

export function useLibraryApps(search: string) {
  return useQuery({
    ...libraryAppsQueryOptions(search),
    placeholderData: keepPreviousData,
    select: ({ apps }) => apps,
  });
}

export function openLibrary(queryClient: QueryClient) {
  return readySoon([
    queryClient.infiniteQuery({
      ...libraryQueryOptions(undefined, undefined),
      staleTime: 'static',
    }),
    loadOnce(queryClient, libraryAppsQueryOptions('')),
  ]);
}

const RECENT = 5;

export function useRecentLibrary() {
  const { data = [], isPending } = useInfiniteQuery(
    libraryQueryOptions(undefined, undefined)
  );

  return { items: data.slice(0, RECENT), loading: isPending };
}

const SEARCH_DELAY_MS = 200;

export function useDebounced(value: string) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), SEARCH_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [value]);

  return debounced;
}

export function useLibrarySearch(kind: LibraryKind | undefined, initial = '') {
  const [search, setSearch] = useState(initial);

  const query = useDebounced(search.trim());

  const library = useInfiniteQuery(
    libraryQueryOptions(kind, query || undefined)
  );

  const list = pagedList(library);

  return {
    empty:
      list.status === 'ready' &&
      !library.isPlaceholderData &&
      list.items.length === 0,
    list,
    query,
    search,
    setSearch,
    settled:
      library.isSuccess &&
      library.fetchStatus === 'idle' &&
      !library.isPlaceholderData,
  };
}

export function libraryTextQueryOptions(id: number) {
  return queryOptions({
    queryKey: [...libraryQueryKey, 'text', id],
    queryFn: async ({ signal }) => {
      const response = await fetch(libraryItemUrl(id), { signal });

      if (!response.ok) {
        throw new Error('Unable to load file');
      }

      return response.text();
    },
    staleTime: Infinity,
  });
}

function appImageUrl(image: number, chat: number, artifactId: string) {
  const { param, route } = artifactApi(chat, artifactId);

  return route.images[':image'].$url({
    param: { ...param, image: String(image) },
  }).href;
}

function libraryImageQueryOptions(
  id: number,
  chat: number,
  guestApp: string | undefined
) {
  const url =
    guestApp === undefined
      ? libraryItemUrl(id, false, chat)
      : appImageUrl(id, chat, guestApp);

  return queryOptions({
    queryKey: ['library-image', url],
    queryFn: async ({ signal }) => {
      const response = await fetch(url, { signal });

      const type = response.headers.get('content-type');

      if (!response.ok || !imageTypes.some((imageType) => imageType === type)) {
        throw new Error('Unable to load image');
      }

      return readDataUrl(await response.blob());
    },
    retry: false,
    staleTime: Infinity,
  });
}

export function useLibraryImages(
  html: string,
  chat: number,
  guestApp?: string
) {
  const ids = [
    ...new Set(
      Array.from(html.matchAll(LIBRARY_IMAGE), ([, id]) => Number(id))
    ),
  ];

  const images = useQueries({
    queries: ids.map((id) => libraryImageQueryOptions(id, chat, guestApp)),
  });

  if (images.some(({ isPending }) => isPending)) {
    return undefined;
  }

  const urls = new Map(ids.map((id, index) => [id, images[index]?.data]));

  return html.replaceAll(
    LIBRARY_IMAGE,
    (reference, id: string) => urls.get(Number(id)) ?? reference
  );
}
