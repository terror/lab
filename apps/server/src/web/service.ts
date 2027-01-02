import type { ConversationId } from '@earendil-works/pi-durable';

import { PrivateAddressError } from '../core/addresses';
import { apiKey } from '../core/credentials';
import { type Field, addressField, keyField } from '../core/fields';
import { within } from '../core/requests';
import { EXA, readWithExa, searchExa } from './exa';
import { EXA_FREE, searchExaFree } from './exa-free';
import { EmptyPageError, readPage } from './page-reader';
import {
  SEARXNG,
  SEARXNG_EXAMPLE,
  checkSearxng,
  searchSearxng,
  searxngAddress,
} from './searxng';
import type { PageOptions, SearchOptions, WebPage, WebResult } from './types';
import { viewed } from './viewer';

type SearchProvider = {
  about?: string;
  check?: (address: string) => Promise<string>;
  connection: () => Promise<string | undefined>;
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
    connection: () => apiKey(EXA),
    fields: [keyField],
    id: EXA,
    name: 'Exa',
    search: searchExa,
  },
  {
    about:
      'Free, with a limit on searches each day. Exa sees what Lab searches for.',
    connection: () => apiKey(EXA_FREE),
    fields: [],
    id: EXA_FREE,
    name: 'Exa without a key',
    search: (_, options, signal) => searchExaFree(options, signal),
  },
];

const DIRECT_TIMEOUT = 8_000;

export const THIN_PAGE = 500;

async function connected() {
  for (const { connection, search } of searchProviders) {
    const found = await connection();

    if (found) {
      return { connection: found, search };
    }
  }

  return undefined;
}

export async function searchAvailable() {
  return (await connected()) !== undefined;
}

function blank({ url }: EmptyPageError): WebPage {
  return { images: [], scripted: true, text: '', title: url, url };
}

async function direct(
  options: PageOptions,
  signal: AbortSignal | undefined
): Promise<{ failure?: unknown; page?: WebPage }> {
  try {
    return { page: await readPage(options, signal) };
  } catch (failure) {
    return failure instanceof EmptyPageError
      ? { failure, page: blank(failure) }
      : { failure };
  }
}

async function read(
  conversationId: ConversationId,
  options: PageOptions,
  signal: AbortSignal | undefined
): Promise<{ failure?: unknown; page: WebPage }> {
  const key = await apiKey(EXA);

  const { failure, page: own } = await direct(
    options,
    key ? within(DIRECT_TIMEOUT, signal) : signal
  );

  signal?.throwIfAborted();

  if (own && (!key || own.text.length >= THIN_PAGE)) {
    return { failure, page: own };
  }

  if (!key || (!own && failure instanceof PrivateAddressError)) {
    throw failure;
  }

  try {
    const page = await readWithExa(conversationId, options, signal, key);

    return {
      page: own
        ? { ...page, frames: own.frames, scripted: own.scripted }
        : page,
    };
  } catch (error) {
    if (!own) {
      throw error;
    }

    return { failure: failure && error, page: own };
  }
}

export async function fetchPage(
  conversationId: ConversationId,
  options: PageOptions,
  signal: AbortSignal | undefined
): Promise<WebPage> {
  const { failure, page } = await read(conversationId, options, signal);

  const shown =
    page.text.length < THIN_PAGE
      ? await viewed(conversationId, page, signal)
      : page;

  if (failure && !shown.viewed) {
    throw failure;
  }

  return shown;
}

export async function searchWeb(
  conversationId: ConversationId,
  options: SearchOptions,
  signal: AbortSignal | undefined
) {
  const provider = await connected();

  if (!provider) {
    throw new Error(
      "Web search isn't set up. The user can add a search provider in Settings → Providers."
    );
  }

  return provider.search(conversationId, options, signal, provider.connection);
}
