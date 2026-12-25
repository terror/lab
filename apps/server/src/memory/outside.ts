import type { Context } from '@earendil-works/chord/context';
import type {
  Cursor,
  EntryRecord,
  ToolExecutionApi,
} from '@earendil-works/pi-durable';
import { type ToolName, isToolName } from '@lab/harness';

import { messageData } from '../chats/message-entry';

const PAGE = 100;

const outside: Record<ToolName, boolean> = {
  artifact_create: false,
  artifact_read: true,
  artifact_state_read: true,
  artifact_update: false,
  ask_user: false,
  chat_delete: false,
  chat_move: false,
  chat_pin: false,
  chat_read: true,
  chat_rename: false,
  chat_search: true,
  codemode: true,
  connector_add: false,
  connector_list: true,
  connector_remove: false,
  connector_update: false,
  delegate: true,
  forget: false,
  image_generate: false,
  library_read: true,
  library_search: false,
  memory_read: false,
  memory_update: false,
  plan_update: false,
  preferences_update: false,
  project_create: false,
  project_delete: false,
  project_file_read: true,
  project_list: false,
  project_update: false,
  remember: false,
  sandbox_edit: false,
  sandbox_exec: true,
  sandbox_list: true,
  sandbox_read: true,
  sandbox_save: false,
  sandbox_upload: false,
  sandbox_write: false,
  schedule_create: false,
  schedule_delete: false,
  schedule_list: false,
  schedule_update: false,
  skill_create: false,
  skill_delete: false,
  skill_read: false,
  skill_update: false,
  tool_output_read: true,
  trash_list: false,
  trash_purge: false,
  trash_restore: false,
  web_fetch: true,
  web_search: true,
};

function isOutside(entry: EntryRecord) {
  return (
    (messageData(entry)?.files.length ?? 0) > 0 ||
    (entry.model ?? []).some(
      (message) =>
        message.role === 'toolResult' &&
        (message.toolName.startsWith('mcp__') ||
          (isToolName(message.toolName) && outside[message.toolName]))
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
