import type { ConversationId } from '@earendil-works/pi-durable';

import { lineage } from '../transcript/lineage';
import { chatSummary } from './actions';

export async function chatOrigin(ownerId: string, id: ConversationId) {
  const segments = await lineage(id);

  const start = segments.find(({ branch }) => branch !== null);

  if (!start?.branch || !start.parent) {
    return null;
  }

  const { conversationId, entryId } = start.parent;

  const chat = await chatSummary(ownerId, conversationId);

  return {
    after: entryId,
    chat: chat ? { id: chat.id, title: chat.title } : null,
    kind: start.branch,
  };
}
