import type { ConversationId } from '@earendil-works/pi-durable';

import { PrivateAddressError } from '../core/addresses';
import { apiKey } from '../core/credentials';
import { type Field, addressField, keyField } from '../core/fields';
import { within } from '../core/requests';
import { EXA_FREE, SEARXNG } from '../core/server-only';
import { workspaceOf } from '../core/workspaces';
import { EXA, readWithExa, searchExa } from './exa';
import { searchExaFree } from './exa-free';
import { readPage } from './page-reader';
import {
  SEARXNG_EXAMPLE,
  checkSearxng,
  searchSearxng,
  searxngAddress,
} from './searxng';
import type { PageOptions, SearchOptions, WebPage, WebResult } from './types';

type SearchProvider = {
  about?: string;
  check?: (address: string) => Promise<string>;
  connection: (workspaceId: number) => Promise<string | undefined>;
  fields: Field[];
  id: string;
  name: string;
  search: (
    conversationId: ConversationId,
    options: SearchOptions,
    signal: AbortSignal | undefined,
    connection: string
  ) => Promise<WebResult[]>;
};

export const searchProviders: readonly SearchProvider[] = [
  {
    check: checkSearxng,
    connection: searxngAddress,
    fields: [addressField(SEARXNG_EXAMPLE)],
    id: SEARXNG,
    name: 'SearXNG',
    search: (_, options, signal, address) =>
      searchSearxng(address, options, signal),
  },
  {
    connection: (workspaceId) => apiKey(workspaceId, EXA),
    fields: [keyField],
    id: EXA,
    name: 'Exa',
    search: searchExa,
  },
  {
    about:
      'Free, with a limit on searches each day. Exa sees what Lab searches for.',
    connection: (workspaceId) => apiKey(workspaceId, EXA_FREE),
    fields: [],
    id: EXA_FREE,
    name: 'Exa without a key',
    search: (_, options, signal) => searchExaFree(options, signal),
  },
];

const DIRECT_TIMEOUT = 8_000;

const THIN_PAGE = 500;

async function connected(workspaceId: number) {
  for (const { connection, search } of searchProviders) {
    const found = await connection(workspaceId);

    if (found) {
      return { connection: found, search };
    }
  }

  return undefined;
}

export async function searchAvailable(workspaceId: number) {
  return (await connected(workspaceId)) !== undefined;
}

export async function fetchPage(
  conversationId: ConversationId,
  options: PageOptions,
  signal: AbortSignal | undefined
): Promise<WebPage> {
  const key = await apiKey(await workspaceOf(conversationId), EXA);

  if (!key) {
    return readPage(options, signal);
  }

  const [direct] = await Promise.allSettled([
    readPage(options, within(DIRECT_TIMEOUT, signal)),
  ]);

  signal?.throwIfAborted();

  if (direct.status === 'rejected') {
    if (direct.reason instanceof PrivateAddressError) {
      throw direct.reason;
    }

    return readWithExa(conversationId, options, signal, key);
  }

  if (direct.value.text.length >= THIN_PAGE) {
    return direct.value;
  }

  return readWithExa(conversationId, options, signal, key).catch(
    () => direct.value
  );
}

export async function searchWeb(
  conversationId: ConversationId,
  options: SearchOptions,
  signal: AbortSignal | undefined
) {
  const provider = await connected(await workspaceOf(conversationId));

  if (!provider) {
    throw new Error(
      "Web search isn't set up. The user can add a search provider in Settings → Providers."
    );
  }

  return provider.search(conversationId, options, signal, provider.connection);
}
