import { type JsonObject, defineDoc } from '@earendil-works/pi-durable';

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
