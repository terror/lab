import type { Context } from '@earendil-works/chord/context';
import type {
  ConversationId,
  EntryRecord,
  ToolExecutionApi,
} from '@earendil-works/pi-durable';
import { pages, requestApproval } from '@lab/harness';
import {
  type ApprovalRequest,
  type ToolName,
  isToolName,
} from '@lab/protocol/details';

import { messageData } from '../chats/message-entry';
import { harness } from '../core/harness';

export const OUTSIDE_CALL_ID = 'copy';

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
  computer_move: false,
  connector_add: true,
  connector_list: true,
  connector_remove: false,
  connector_update: true,
  delegate: true,
  directions: true,
  forget: false,
  image_generate: false,
  library_read: true,
  library_search: true,
  location_ask: false,
  map_show: false,
  memory_read: false,
  memory_update: false,
  place_search: true,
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
  sandbox_search: true,
  sandbox_upload: false,
  sandbox_write: false,
  schedule_create: false,
  schedule_delete: false,
  schedule_list: false,
  schedule_unchanged: false,
  schedule_update: false,
  skill_create: false,
  skill_delete: false,
  skill_read: false,
  skill_update: false,
  tool_output_read: true,
  trash_list: true,
  trash_purge: false,
  trash_restore: false,
  web_fetch: true,
  web_search: true,
};

function isOutside(entry: EntryRecord) {
  const sent = messageData(entry);

  return (
    sent?.sender.kind === 'agent' ||
    (sent?.files.length ?? 0) > 0 ||
    (entry.model ?? []).some(
      (message) =>
        message.role === 'toolResult' &&
        (message.toolCallId === OUTSIDE_CALL_ID ||
          !isToolName(message.toolName) ||
          outside[message.toolName])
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
    : { approval: undefined, approved: true };
}
