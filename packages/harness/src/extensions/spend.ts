import {
  type ConversationId,
  ToolTask,
  defineExtension,
  hook,
} from '@earendil-works/pi-durable';

export type Blocked = (conversationId: ConversationId) => Promise<boolean>;

export function spend(blocked: Blocked) {
  return defineExtension({
    hooks: [
      hook(ToolTask, {
        afterTool: async (call, result, api) => {
          if (call.parent || !(await blocked(api.conversationId))) {
            return undefined;
          }

          return { ...result, control: { ...result.control, terminate: true } };
        },
      }),
    ],
    name: 'lab.spend',
  });
}
