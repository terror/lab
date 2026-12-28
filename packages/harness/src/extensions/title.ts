import type { Context } from '@earendil-works/chord/context';
import { contentText } from '@earendil-works/pi-ai';
import {
  type Conversation,
  GenerationTask,
  type RegistryReader,
  defineExtension,
  defineTask,
  hook,
  runEndTask,
} from '@earendil-works/pi-durable';

import { type HelperUsage, completeHelper, helperModels } from '../helper';
import { conversationDoc } from './docs';

const MESSAGE_LIMIT = 2_000;

const TITLE_TASK = 'lab.title.generate';

const PROMPT =
  'Write a title of at most six words for the conversation below. Reply with only the title, without quotes or punctuation at the end.';

export function plainTitle(value: string) {
  const [line = ''] = value.trim().split('\n');

  return line
    .replace(/^\s*(?:#+|>)\s*/, '')
    .replace(/\*+|`+|__/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?:]+$/, '')
    .replace(/^["'“‘]([^"“”]*)["'”’]$/, '$1')
    .replace(/[.!?:]+$/, '')
    .trim();
}

export const TitleDoc = conversationDoc<{
  requested: boolean;
  title: string | null;
}>('lab.title', () => ({ requested: false, title: null }));

function generateTitle(onHelperUsage: HelperUsage) {
  return defineTask<Record<string, never>, { phase: 'generate' }, null>({
    name: TITLE_TASK,
    version: 1,
    initial: () => ({ phase: 'generate' }),
    phases: {
      generate: async (_task, runtime, context) => {
        const finish = (value: string) =>
          runtime.commit(async (tx) => {
            const doc = await tx.doc(TitleDoc, runtime.conversationId);

            if (value && !doc.title) {
              doc.title = value;
            }

            return {
              status: 'terminal',
              outcome: { status: 'completed', result: null },
            };
          }, context);

        const agent = await runtime.agent(context);

        const candidates = helperModels(runtime.models, agent.model);

        if (candidates.length === 0) {
          return finish('');
        }

        const { items } = await runtime.entries(
          { order: 'ascending' },
          8,
          undefined,
          context
        );

        const transcript = items
          .flatMap((entry) => entry.model ?? [])
          .filter(({ role }) => role === 'user' || role === 'assistant')
          .map(
            (message) =>
              `${message.role}: ${contentText(message.content, '').slice(0, MESSAGE_LIMIT)}`
          )
          .join('\n\n');

        const answer = await completeHelper(runtime.models, candidates, {
          conversationId: runtime.conversationId,
          input: transcript,
          maxTokens: 32,
          onUsage: (message) =>
            onHelperUsage(runtime.conversationId, 'title', message),
          prompt: PROMPT,
          signal: runtime.signal,
        });

        runtime.signal.throwIfAborted();

        return finish(
          answer && answer.message.stopReason !== 'error'
            ? plainTitle(answer.text)
            : ''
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
}

export function title(onHelperUsage: HelperUsage) {
  const GenerateTitle = generateTitle(onHelperUsage);

  return defineExtension({
    name: 'lab.title',
    tasks: [GenerateTitle],
    hooks: [
      hook(GenerationTask, {
        afterRun: async (_run, api, context) => {
          const doc = await api.snapshot(TitleDoc, api.conversationId, context);

          if (doc?.title) {
            return undefined;
          }

          return { tasks: [runEndTask(GenerateTitle, {})] };
        },
      }),
    ],
  });
}

export async function titleChat(
  conversation: Conversation,
  registry: RegistryReader,
  context: Context
) {
  const task = registry.snapshot().task(TITLE_TASK) as
    | ReturnType<typeof generateTitle>
    | undefined;

  if (!task) {
    return;
  }

  await conversation.commit(async (tx) => {
    const doc = await tx.doc(TitleDoc, conversation.id);

    if (!doc.title && !doc.requested) {
      doc.requested = true;

      await tx.createTask(
        task,
        {},
        { background: true, ownership: { kind: 'conversation' } }
      );
    }
  }, context);
}
