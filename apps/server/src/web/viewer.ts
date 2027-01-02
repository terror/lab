import type { ConversationId } from '@earendil-works/pi-durable';

import { isShared, requireChat } from '../core/records';
import { report } from '../core/report';
import { computerFor, computersOf } from '../sandbox/chat-computer';
import { viewPage } from '../sandbox/page-view';
import { placeOf } from '../sandbox/place';
import { networkMode } from '../sandbox/service';
import type { WebPage } from './types';

async function computer(
  conversationId: ConversationId,
  signal: AbortSignal | undefined
) {
  const { id, ownerId } = await requireChat(conversationId);

  if ((await isShared(id)) || (await networkMode(ownerId)) !== 'any') {
    return undefined;
  }

  const { cloud } = await computersOf(ownerId);

  const { place } = await placeOf(conversationId);

  return cloud && place === 'cloud'
    ? computerFor({ change: { signal }, conversationId, place })
    : undefined;
}

export async function viewed(
  conversationId: ConversationId,
  page: WebPage,
  signal: AbortSignal | undefined
): Promise<WebPage> {
  if (!page.scripted && !page.frames?.length) {
    return page;
  }

  try {
    const found = await computer(conversationId, signal);

    const view = found && (await viewPage(found, page.url));

    if (!view) {
      return page;
    }

    const text = [...new Set(view.frames.map((frame) => frame.text))]
      .filter(Boolean)
      .join('\n\n');

    if (view.documents.length === 0 && text.length <= page.text.length) {
      return page;
    }

    const own = page.text.trim();

    return {
      ...page,
      text: own && !text.includes(own) ? `${own}\n\n${text}` : text,
      title: page.title === page.url ? view.title || page.title : page.title,
      viewed: { documents: view.documents, picture: view.picture },
    };
  } catch (error) {
    signal?.throwIfAborted();
    report(error);

    return page;
  }
}
