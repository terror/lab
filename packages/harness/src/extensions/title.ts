import type { Context } from '@earendil-works/chord/context';
import { contentText } from '@earendil-works/pi-ai';
import {
  type Conversation,
  type EntryId,
  GenerationTask,
  type RegistryReader,
  type TaskId,
  type Tx,
  defineExtension,
  defineTask,
  hook,
  hookTask,
} from '@earendil-works/pi-durable';

import { type HelperUsage, completeHelper, helperModels } from '../helper';
import { templates } from '../prompts';
import type { ModelsFor } from '../routing';
import { conversationDoc } from './docs';

const MESSAGE_LIMIT = 2_000;

const TITLE_TASK = 'lab.title.generate';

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

type Title = {
  after?: EntryId;
  task?: TaskId;
  title: string | null;
};

export const TitleDoc = conversationDoc<Title>('lab.title', () => ({
  title: null,
}));

function settled(doc: Title) {
  return Boolean(doc.title) && doc.after === undefined;
}

async function unfinished(tx: Tx, id: TaskId | undefined) {
  const task = id === undefined ? undefined : await tx.task(id);

  return task && task.state.status !== 'terminal' ? task.id : undefined;
}

function generateTitle(modelsFor: ModelsFor, onHelperUsage: HelperUsage) {
  return defineTask<
    Record<string, never>,
    { phase: 'claim' } | { after?: EntryId; phase: 'generate' },
    null
  >({
    name: TITLE_TASK,
    version: 1,
    initial: () => ({ phase: 'claim' }),
    phases: {
      claim: async (_task, runtime, context) => {
        await runtime.commit(async (tx) => {
          const doc = await tx.doc(TitleDoc, runtime.conversationId);

          if (settled(doc)) {
            return {
              status: 'terminal',
              outcome: { status: 'completed', result: null },
            };
          }

          const writer = await unfinished(tx, doc.task);

          if (writer !== undefined && writer !== runtime.taskId) {
            return {
              status: 'waiting',
              checkpoint: { phase: 'claim' },
              on: [writer],
              policy: 'allSettled',
            };
          }

          doc.task = runtime.taskId;

          return {
            status: 'running',
            checkpoint: {
              ...(doc.after !== undefined && { after: doc.after }),
              phase: 'generate',
            },
          };
        }, context);
      },
      generate: async ({ state }, runtime, context) => {
        const finish = (value: string) =>
          runtime.commit(async (tx) => {
            const doc = await tx.doc(TitleDoc, runtime.conversationId);

            if (value && !settled(doc)) {
              doc.title = value;
              delete doc.after;
            }

            return {
              status: 'terminal',
              outcome: { status: 'completed', result: null },
            };
          }, context);

        const agent = await runtime.agent(context);

        const models = await modelsFor(runtime.conversationId);

        const candidates = helperModels(models, agent.model);

        if (candidates.length === 0) {
          return finish('');
        }

        const { items } = await runtime.entries(
          { minEntryId: state.checkpoint.after, order: 'ascending' },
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

        const answer = await completeHelper(models, candidates, {
          conversationId: runtime.conversationId,
          input: transcript,
          maxTokens: 32,
          onUsage: (message) =>
            onHelperUsage(runtime.conversationId, 'title', message),
          prompt: templates.title,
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

export function title(modelsFor: ModelsFor, onHelperUsage: HelperUsage) {
  const GenerateTitle = generateTitle(modelsFor, onHelperUsage);

  return defineExtension({
    name: 'lab.title',
    tasks: [GenerateTitle],
    hooks: [
      hook(GenerationTask, {
        afterRun: async (_run, api, context) => {
          const doc = await api.snapshot(TitleDoc, api.conversationId, context);

          if (doc && settled(doc)) {
            return undefined;
          }

          return { tasks: [hookTask(GenerateTitle, {})] };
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

    if (!settled(doc) && (await unfinished(tx, doc.task)) === undefined) {
      doc.task = await tx.createTask(
        task,
        {},
        { background: true, ownership: { kind: 'conversation' } }
      );
    }
  }, context);
}
