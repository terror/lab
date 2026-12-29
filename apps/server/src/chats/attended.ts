import type { Context } from '@earendil-works/chord/context';
import type {
  ConversationId,
  ToolExecutionApi,
} from '@earendil-works/pi-durable';

import { harness } from '../core/harness';
import { latestMessage, messageData } from './message-entry';

export function inScript({ callId }: Pick<ToolExecutionApi, 'callId'>) {
  return callId.includes('/');
}

export async function starters(
  id: ConversationId,
  context: Context
): Promise<ConversationId[]> {
  const record = await harness().commit((tx) => tx.conversation(id), context);

  const parent = record?.owner?.conversationId;

  return parent === undefined
    ? [id]
    : [id, ...(await starters(parent, context))];
}

async function scheduled(id: ConversationId, context: Context) {
  const conversation = await harness().conversation(id, context);

  const message = conversation && (await latestMessage(conversation));

  return message !== undefined && messageData(message)?.scheduled !== undefined;
}

export async function attended(api: ToolExecutionApi, context: Context) {
  return (
    !inScript(api) &&
    (await starters(api.conversationId, context)).length === 1 &&
    !(await scheduled(api.conversationId, context))
  );
}
