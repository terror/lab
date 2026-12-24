import type { Context } from '@earendil-works/chord/context';
import type {
  Cursor,
  EntryRecord,
  ToolExecutionApi,
} from '@earendil-works/pi-durable';
import type { ToolName } from '@lab/harness';

import { messageData } from '../chats/message-entry';

const PAGE = 100;

const outside = new Set<string>([
  'artifact_read',
  'artifact_state_read',
  'chat_read',
  'chat_search',
  'codemode',
  'delegate',
  'library_read',
  'project_file_read',
  'sandbox_exec',
  'sandbox_list',
  'sandbox_read',
  'tool_output_read',
  'web_fetch',
  'web_search',
] satisfies ToolName[]);

function isOutside(entry: EntryRecord) {
  return (
    (messageData(entry)?.files.length ?? 0) > 0 ||
    (entry.model ?? []).some(
      (message) =>
        message.role === 'toolResult' &&
        (outside.has(message.toolName) || message.toolName.startsWith('mcp__'))
    )
  );
}

export async function readOutside(
  api: ToolExecutionApi,
  context: Context,
  cursor?: Cursor
): Promise<boolean> {
  const { items, next } = await api.commit(
    (tx) =>
      tx.scanEntries({ conversationId: api.conversationId }, PAGE, cursor),
    context
  );

  if (items.some(isOutside)) {
    return true;
  }

  return next === undefined ? false : readOutside(api, context, next);
}
