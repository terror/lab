import {
  type ConversationId,
  GenerationTask,
  defineExtension,
  defineTask,
  hook,
  hookTask,
} from '@earendil-works/pi-durable';

export type Blocked = (conversationId: ConversationId) => Promise<boolean>;

const StopRun = defineTask<
  Record<string, never>,
  { phase: 'stop' },
  { terminate: true }
>({
  name: 'lab.spend.stop',
  version: 1,
  initial: () => ({ phase: 'stop' }),
  phases: {
    stop: async (_task, runtime, context) => {
      await runtime.commit(
        () => ({
          status: 'terminal',
          outcome: { status: 'completed', result: { terminate: true } },
        }),
        context
      );
    },
  },
  abort: async (_task, runtime, context) => {
    await runtime.commit(
      () => ({ status: 'terminal', outcome: { status: 'aborted' } }),
      context
    );
  },
});

export function spend(blocked: Blocked) {
  return defineExtension({
    hooks: [
      hook(GenerationTask, {
        afterTools: async (_assistant, _results, api) =>
          (await blocked(api.conversationId))
            ? { tasks: [hookTask(StopRun, {})] }
            : undefined,
      }),
    ],
    name: 'lab.spend',
    tasks: [StopRun],
  });
}
