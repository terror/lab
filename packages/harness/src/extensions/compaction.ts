import type { Message } from '@earendil-works/pi-ai';
import {
  AgentDoc,
  CompactionTask,
  defineExtension,
  hook,
} from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';

import { type HelperUsage, completeHelper, helperModels } from '../helper';
import { templates } from '../prompts';
import type { ModelsFor } from '../routing';

const TOOL_OUTPUT = 2_000;

const TOOL_INPUT = 300;

const MAX_TOKENS = 8_192;

const OWN_MAX_TOKENS = 16_384;

function cut(value: string, limit: number) {
  return value.length > limit
    ? `${value.slice(0, limit)} [${value.length - limit} more characters]`
    : value;
}

function text(content: Message['content']) {
  if (typeof content === 'string') {
    return content;
  }

  return content
    .map((part) => {
      switch (part.type) {
        case 'image':
        case 'thinking':
          return '';
        case 'text':
          return part.text;
        case 'toolCall':
          return `[called ${part.name} with ${cut(JSON.stringify(part.arguments), TOOL_INPUT)}]`;
        default:
          return assertNever(part);
      }
    })
    .filter(Boolean)
    .join('\n');
}

function serialize(messages: readonly Message[]) {
  return messages
    .map((message) => {
      switch (message.role) {
        case 'assistant':
        case 'system':
        case 'user':
          return `${message.role}: ${text(message.content)}`;
        case 'toolResult':
          return `tool ${message.toolName}: ${cut(text(message.content), TOOL_OUTPUT)}`;
        default:
          return assertNever(message);
      }
    })
    .join('\n\n');
}

export function compaction(modelsFor: ModelsFor, onHelperUsage: HelperUsage) {
  return defineExtension({
    name: 'lab.compaction',
    hooks: [
      hook(CompactionTask, {
        beforeCompact: async ({ instructions, messages }, api, context) => {
          const saved = await api.memo<string>('summary', context);

          if (saved) {
            return { kind: 'summary', summary: saved };
          }

          const agent = await api.snapshot(
            AgentDoc,
            api.conversationId,
            context
          );

          const transcript = serialize(messages);

          const models = await modelsFor(api.conversationId);

          const summarize = async (
            candidates: ReturnType<typeof helperModels>,
            maxTokens: number
          ) => {
            const answer = await completeHelper(models, candidates, {
              conversationId: api.conversationId,
              input: transcript,
              maxTokens,
              onUsage: (message) =>
                onHelperUsage(api.conversationId, 'compaction', message),
              prompt: templates.compaction({
                instructions: instructions ?? null,
              }),
              signal: context.abortSignal,
            });

            context.abortSignal?.throwIfAborted();

            return answer?.message.stopReason === 'stop' ? answer.text : '';
          };

          const candidates = helperModels(models, agent?.model);

          const own = candidates.at(-1);

          const summary =
            (await summarize(
              candidates.filter(
                ({ contextWindow }) => transcript.length <= contextWindow * 2
              ),
              MAX_TOKENS
            )) ||
            (own &&
              (await summarize(
                [own],
                Math.min(OWN_MAX_TOKENS, own.maxTokens)
              )));

          return summary
            ? {
                kind: 'summary',
                summary: await api.memo('summary', summary, context),
              }
            : undefined;
        },
      }),
    ],
  });
}
