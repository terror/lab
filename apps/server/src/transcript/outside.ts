import type { Context } from '@earendil-works/chord/context';
import type {
  ConversationId,
  EntryRecord,
  ToolExecutionApi,
} from '@earendil-works/pi-durable';
import { pages, requestApproval } from '@lab/harness';
import { type ApprovalRequest, isToolName } from '@lab/protocol/details';
import { agentOf } from '@lab/protocol/messages';
import { toolPolicy } from '@lab/protocol/tools';

import { harness } from '../core/harness';
import { messageData } from './message-entry';

export const OUTSIDE_CALL_ID = 'copy';

const PAGE = 100;

function isOutside(entry: EntryRecord) {
  const sent = messageData(entry);

  return (
    (sent && agentOf(sent.sender) !== undefined) ||
    (sent?.files.length ?? 0) > 0 ||
    (entry.model ?? []).some(
      (message) =>
        message.role === 'toolResult' &&
        (message.toolCallId === OUTSIDE_CALL_ID ||
          !isToolName(message.toolName) ||
          toolPolicy[message.toolName].outside)
    )
  );
}

export async function readOutside(
  conversationId: ConversationId,
  context: Context
): Promise<boolean> {
  for await (const items of pages((cursor) =>
    harness().commit(
      (tx) => tx.scanEntries({ conversationId }, PAGE, cursor),
      context
    )
  )) {
    if (items.some(isOutside)) {
      return true;
    }
  }

  return false;
}

export async function approve(
  api: ToolExecutionApi,
  context: Context,
  request: ApprovalRequest
) {
  return (await readOutside(api.conversationId, context))
    ? requestApproval(api, context, request)
    : undefined;
}
