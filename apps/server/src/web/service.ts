import type { ConversationId } from '@earendil-works/pi-durable';

import { PrivateAddressError } from '../core/addresses';
import { apiKey } from '../core/credentials';
import { within } from '../core/requests';
import { EXA, readWithExa, searchExa } from './exa';
import { readPage } from './page-reader';
import type { PageOptions, SearchOptions, WebPage } from './types';

export const searchProviders = [{ id: EXA, name: 'Exa' }];

const DIRECT_TIMEOUT = 8_000;

const THIN_PAGE = 500;

export async function searchAvailable() {
  return (await apiKey(EXA)) !== undefined;
}

export async function fetchPage(
  conversationId: ConversationId,
  options: PageOptions,
  signal: AbortSignal | undefined
): Promise<WebPage> {
  if (!(await apiKey(EXA))) {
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

    return readWithExa(conversationId, options, signal);
  }

  if (direct.value.text.length >= THIN_PAGE) {
    return direct.value;
  }

  return readWithExa(conversationId, options, signal).catch(() => direct.value);
}

export function searchWeb(
  conversationId: ConversationId,
  options: SearchOptions,
  signal: AbortSignal | undefined
) {
  return searchExa(conversationId, options, signal);
}
