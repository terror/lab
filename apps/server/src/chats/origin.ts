import type { ConversationId } from '@earendil-works/pi-durable';

import { isBranch, lineage } from '../transcript/lineage';
import { chatSummary } from './changes';

export async function chatOrigin(ownerId: string, id: ConversationId) {
  const segments = await lineage(id);

  const branch = segments.map(({ relation }) => relation).find(isBranch);

  if (!branch) {
    return null;
  }

  const chat = await chatSummary(ownerId, branch.parentId);

  return {
    after: branch.parentEntryId,
    chat: chat ? { id: chat.id, title: chat.title } : null,
    kind: branch.kind,
  };
}
