import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';

import { call, client } from './client';

export const searchScopes = [
  { id: 'pages', label: 'Go to' },
  { id: 'chats', label: 'Chats' },
  { id: 'projects', label: 'Projects' },
  { id: 'apps', label: 'Apps' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'files', label: 'Files' },
  { id: 'actions', label: 'Actions' },
  { id: 'settings', label: 'Settings' },
] as const;

export type SearchScope = (typeof searchScopes)[number]['id'];

export type SearchResults = InferResponseType<typeof client.search.$get, 200>;

export type Segment = SearchResults['chats'][number]['snippet'] extends
  | (infer S)[]
  | null
  ? S
  : never;

const PREVIEW = 3;

export function matches(text: string, query: string) {
  return query !== '' && text.toLowerCase().includes(query.toLowerCase());
}

export function matchesWords(phrases: readonly string[], query: string) {
  return (
    query !== '' &&
    phrases.some((phrase) => ` ${phrase}`.includes(` ${query.toLowerCase()}`))
  );
}

export function previewRows<T>(
  rows: T[],
  expanded: boolean,
  preview = PREVIEW
) {
  const shown =
    !expanded && rows.length > preview + 1 ? rows.slice(0, preview) : rows;

  return { hidden: rows.length - shown.length, rows: shown };
}

export function useChatMatches(id: number, query: string) {
  return useQuery({
    enabled: query.length > 0,
    placeholderData: keepPreviousData,
    queryKey: ['matches', id, query],
    queryFn: ({ signal }) =>
      call(
        client.conversations[':id'].matches.$get(
          { param: { id: String(id) }, query: { q: query } },
          { init: { signal } }
        )
      ),
  });
}

export function useWorkspaceSearch(query: string) {
  return useQuery({
    enabled: query.length > 0,
    placeholderData: keepPreviousData,
    queryKey: ['search', query],
    queryFn: ({ signal }) =>
      call(client.search.$get({ query: { q: query } }, { init: { signal } })),
  });
}
