import type { ConversationId } from '@earendil-works/pi-durable';

import { OwnerlessChat, requireChat } from './records';
import { report } from './report';

export const FIRST_WORKSPACE = 1;

export const LEGACY_PATH_WORKSPACE = 1;

const NO_WORKSPACE = 'Lab couldn’t look up this chat’s workspace.';

const LOOKUP_FAILED =
  'Database connection lost while looking up this chat’s workspace.';

export async function workspaceOf(conversationId: ConversationId) {
  const chat = await requireChat(conversationId).catch((error: unknown) => {
    report(error);

    return error instanceof OwnerlessChat ? NO_WORKSPACE : LOOKUP_FAILED;
  });

  if (typeof chat === 'string') {
    throw new Error(chat);
  }

  return chat.workspaceId;
}
