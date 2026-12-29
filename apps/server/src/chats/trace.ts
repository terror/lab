import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Message } from '@earendil-works/pi-ai';
import {
  CompactionEntry,
  type Conversation,
  type EntryRecord,
  ResetEntry,
} from '@earendil-works/pi-durable';
import { pages } from '@lab/harness';
import { assertNever } from '@lab/protocol/assert';
import { readDetails } from '@lab/protocol/details';

import { harness } from '../core/harness';
import { toConversationId } from '../core/ids';
import {
  HANDOFF_KIND,
  type Sender,
  messageData,
} from '../transcript/message-entry';

const PAGE = 100;

type Part = Exclude<Message['content'], string>[number];

type Of<Role extends Message['role']> = Extract<Message, { role: Role }>;

function known(...facts: (string | false | undefined)[]) {
  return facts.filter((fact) => typeof fact === 'string');
}

function json(value: unknown) {
  return JSON.stringify(value, null, 2);
}

function partText(part: Part) {
  switch (part.type) {
    case 'image':
      return `[${part.mimeType}]`;
    case 'text':
      return part.text;
    case 'thinking':
      return `<thinking>\n${part.redacted ? '[redacted]' : part.thinking}\n</thinking>`;
    case 'toolCall':
      return known(
        `<call tool="${part.name}" id="${part.id}">\n${json(part.arguments)}\n</call>`,
        part.argumentsError
      ).join('\n\n');
    default:
      return assertNever(part);
  }
}

function contentParts({ content }: Message) {
  return typeof content === 'string' ? [content] : content.map(partText);
}

function names(tools: readonly { name: string }[] | undefined) {
  return tools?.map(({ name }) => name).join(', ');
}

function systemParts({ sections, toolsAdded, toolsRemoved }: Of<'system'>) {
  const added = names(toolsAdded);
  const removed = names(toolsRemoved);

  return known(
    ...Object.entries(sections ?? {}).map(
      ([name, section]) =>
        `<section name="${name}">\n${section ?? '[removed]'}\n</section>`
    ),
    added && `Tools added: ${added}`,
    removed && `Tools removed: ${removed}`
  );
}

function messageText(message: Message) {
  switch (message.role) {
    case 'assistant':
      return [...contentParts(message), ...known(message.errorMessage)];
    case 'system':
      return [...contentParts(message), ...systemParts(message)];
    case 'toolResult':
      return [
        ...contentParts(message),
        ...(message.nestedCalls
          ? [`<nested-calls>\n${json(message.nestedCalls)}\n</nested-calls>`]
          : []),
      ];
    case 'user':
      return contentParts(message);
    default:
      return assertNever(message);
  }
}

function partsText(message: Message, type: 'text' | 'thinking') {
  if (typeof message.content === 'string') {
    return type === 'text' ? message.content : '';
  }

  return message.content
    .flatMap((part) => {
      switch (part.type) {
        case 'text':
          return type === 'text' ? [part.text] : [];
        case 'thinking':
          return type === 'thinking' && !part.redacted ? [part.thinking] : [];
        case 'image':
        case 'toolCall':
          return [];
        default:
          return assertNever(part);
      }
    })
    .join('\n\n');
}

function took(milliseconds: number | undefined) {
  return milliseconds !== undefined && `${Math.round(milliseconds)} ms`;
}

function answerFacts({
  durationMs,
  model,
  provider,
  stopReason,
  thinkingLevel,
  usage,
}: Of<'assistant'>) {
  return known(
    `${provider}/${model}`,
    thinkingLevel && `thinking ${thinkingLevel}`,
    `${usage.input} in`,
    usage.cacheRead > 0 && `${usage.cacheRead} cache read`,
    usage.cacheWrite > 0 && `${usage.cacheWrite} cache write`,
    `${usage.output} out`,
    `$${usage.cost.total.toFixed(4)}`,
    took(durationMs),
    stopReason
  );
}

const userTitles = new Map([
  [CompactionEntry.kind, 'Compaction'],
  [HANDOFF_KIND, 'Shared'],
  [ResetEntry.kind, 'Reset'],
]);

function senderFacts(sender: Sender) {
  switch (sender.kind) {
    case 'agent':
    case 'owner':
      return [];
    case 'person':
      return known(sender.name, !sender.asked && 'not asking Lab');
    case 'schedule':
      return [`scheduled task ${sender.task}`];
    default:
      return assertNever(sender);
  }
}

function describe(entry: EntryRecord, message: Message) {
  switch (message.role) {
    case 'assistant':
      return {
        facts: answerFacts(message),
        failed: ['aborted', 'error'].includes(message.stopReason),
        title: 'Assistant',
      };
    case 'system':
      return { facts: [], failed: false, title: 'System prompt' };
    case 'toolResult':
      return {
        facts: known(
          message.toolCallId,
          took(message.durationMs),
          message.isError && 'error'
        ),
        failed: message.isError,
        title: `${message.toolName} result`,
      };
    case 'user': {
      const data = messageData(entry);

      return {
        facts: data ? senderFacts(data.sender) : [],
        failed: false,
        title: userTitles.get(entry.kind) ?? 'User',
      };
    }
    default:
      return assertNever(message);
  }
}

function modelDetail(message: Of<'assistant'>) {
  const { cacheRead, cacheWrite, cost, input, output } = message.usage;

  return {
    cacheRead,
    cacheWrite,
    calls: message.content.flatMap((part) =>
      part.type === 'toolCall'
        ? [
            {
              args: part.arguments,
              id: part.id,
              name: part.name,
            },
          ]
        : []
    ),
    cost: cost.total,
    durationMs: message.durationMs ?? 0,
    error: message.errorMessage ?? null,
    input,
    kind: 'model' as const,
    model: `${message.provider}/${message.model}`,
    output,
    stopReason: message.stopReason,
    text: partsText(message, 'text'),
    thinking: partsText(message, 'thinking'),
    thinkingLevel: message.thinkingLevel ?? null,
  };
}

function detailOf(entry: EntryRecord, message: Message | undefined) {
  switch (message?.role) {
    case 'assistant':
      return modelDetail(message);
    case 'system':
      return { kind: 'system' as const };
    case 'toolResult':
      return {
        callId: message.toolCallId,
        details: message.details as unknown,
        durationMs: message.durationMs ?? null,
        kind: 'tool' as const,
      };
    case 'user':
      return {
        kind: userTitles.has(entry.kind)
          ? ('marker' as const)
          : ('message' as const),
      };
    case undefined:
      return { kind: 'marker' as const };
    default:
      return assertNever(message);
  }
}

type Agent = { callId: string; id: number; title: string };

export function traceStep(entry: EntryRecord, agent: Agent | null) {
  const [message] = entry.model ?? [];

  const context = {
    detail: detailOf(entry, message),
    head: entry.head ?? null,
    omits: (entry.edits ?? []).flatMap(({ action, target }) =>
      action === 'omit' ? [target] : []
    ),
  };

  const edits = (entry.edits ?? []).map(
    ({ action, target }) => `${action} entry ${target}`
  );

  if (!message) {
    return {
      ...context,
      agent,
      at: null,
      facts: edits,
      failed: false,
      id: entry.id,
      text: entry.data === undefined ? '' : json(entry.data),
      title: userTitles.get(entry.kind) ?? entry.kind,
    };
  }

  const { facts, failed, title } = describe(entry, message);

  return {
    ...context,
    agent,
    at: new Date(message.timestamp).toISOString(),
    facts: [...facts, ...edits],
    failed,
    id: entry.id,
    text: (entry.model ?? []).flatMap(messageText).filter(Boolean).join('\n\n'),
    title,
  };
}

export type TraceStep = ReturnType<typeof traceStep>;

export async function allEntries(
  conversation: Conversation
): Promise<EntryRecord[]> {
  return (
    await Array.fromAsync(
      pages((cursor) =>
        conversation.entries(
          { order: 'ascending' },
          PAGE,
          cursor,
          BACKGROUND_CONTEXT
        )
      )
    )
  ).flat();
}

async function subagentSteps(entry: EntryRecord): Promise<TraceStep[]> {
  const [message] = entry.model ?? [];

  if (message?.role !== 'toolResult' || message.toolName !== 'delegate') {
    return [];
  }

  const { subagents = [] } = readDetails('delegate', message.details) ?? {};

  const steps = await Promise.all(
    subagents.map(async ({ id, title }) => {
      const subagent =
        id !== undefined &&
        (await harness().conversation(
          toConversationId(id),
          BACKGROUND_CONTEXT
        ));

      return subagent
        ? traceChat(subagent, {
            callId: message.toolCallId,
            id: subagent.id,
            title,
          })
        : [];
    })
  );

  return steps.flat();
}

export async function traceChat(
  conversation: Conversation,
  agent: Agent | null = null
): Promise<TraceStep[]> {
  const entries = await allEntries(conversation);

  const steps = await Promise.all(
    entries.map(async (entry) => [
      traceStep(entry, agent),
      ...(await subagentSteps(entry)),
    ])
  );

  return steps.flat();
}
