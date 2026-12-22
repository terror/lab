import {
  type ConversationId,
  type JsonObject,
  defineDoc,
} from '@earendil-works/pi-durable';

export type Owner = (conversationId: ConversationId) => Promise<string>;

export function conversationDoc<T extends JsonObject>(
  kind: string,
  initial: () => T
) {
  return defineDoc<T>({
    checkpointWhen: () => true,
    fork: 'current',
    history: 'latest',
    initial,
    kind,
    scope: 'conversation',
    version: 1,
  });
}
