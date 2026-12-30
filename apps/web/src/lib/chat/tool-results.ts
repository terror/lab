import type {
  EntryRecord,
  LiveState,
  TranscriptItem,
} from '@earendil-works/pi-durable';
import { assertNever } from '@lab/protocol/assert';
import { z } from 'zod';

import { contentText } from './parts';
import type { Row, Span } from './rows';

export type ToolResult = {
  details?: unknown;
  output: string;
  span?: Span;
  status: 'done' | 'failed' | 'stopped';
};

export type ToolProgress = {
  details?: unknown;
  output?: string;
  status: NonNullable<LiveState['tools']>[number]['status'];
};

export type Results = ReadonlyMap<string, ToolResult>;

export type Progress = ReadonlyMap<string, ToolProgress>;

const diagnosticsSchema = z.object({
  diagnostics: z.array(z.object({ code: z.string() })),
});

function resultStatus(isError: boolean, data: unknown): ToolResult['status'] {
  const aborted = diagnosticsSchema
    .safeParse(data)
    .data?.diagnostics.some(({ code }) => code === 'aborted');

  if (aborted) {
    return 'stopped';
  }

  return isError ? 'failed' : 'done';
}

type ResultMessage = Extract<
  NonNullable<EntryRecord['model']>[number],
  { role: 'toolResult' }
>;

const resultCache = new WeakMap<
  EntryRecord,
  { result: ToolResult; start: number | undefined }
>();

function cachedResult(
  entry: EntryRecord,
  message: ResultMessage,
  start: number | undefined
) {
  const cached = resultCache.get(entry);

  if (cached && cached.start === start) {
    return cached.result;
  }

  const result: ToolResult = {
    details: message.details,
    output: contentText(message.content),
    span: start === undefined ? undefined : { end: message.timestamp, start },
    status: resultStatus(message.isError, entry.data),
  };

  resultCache.set(entry, { result, start });

  return result;
}

export function toolResults(items: readonly TranscriptItem[]) {
  const issued = new Map<string, number>();
  const results = new Map<string, ToolResult>();

  for (const item of items) {
    if (item.kind !== 'entry') {
      continue;
    }

    const message = item.entry.model?.[0];

    if (!message) {
      continue;
    }

    switch (message.role) {
      case 'assistant':
        for (const part of message.content) {
          if (part.type === 'toolCall') {
            issued.set(part.id, message.timestamp + (message.durationMs ?? 0));
          }
        }

        break;
      case 'system':
      case 'user':
        break;
      case 'toolResult': {
        const start = issued.get(message.toolCallId);

        results.set(
          message.toolCallId,
          cachedResult(item.entry, message, start)
        );

        break;
      }
      default:
        assertNever(message);
    }
  }

  return results;
}

export function sameResults(first: Results, second: Results) {
  return (
    first.size === second.size &&
    [...first].every(([id, result]) => second.get(id) === result)
  );
}

export function toolProgress(tools: LiveState['tools'] | undefined) {
  return new Map<string, ToolProgress>(
    (tools ?? []).map(({ callId, details, output, status }) => [
      callId,
      { details, output, status },
    ])
  );
}

export function ownResults(row: Row, results: Results): Results {
  const calls =
    row.kind === 'assistant'
      ? row.parts.filter((part) => part.type === 'toolCall')
      : [];

  return new Map(
    calls.flatMap(({ id }) => {
      const result = results.get(id);

      return result ? [[id, result] as const] : [];
    })
  );
}

export function toolHistory(rows: readonly Row[], results: Results) {
  return rows
    .flatMap((row) => (row.kind === 'assistant' ? row.parts : []))
    .flatMap((part) =>
      part.type === 'toolCall'
        ? [
            {
              args: part.arguments,
              details: results.get(part.id)?.details,
              name: part.name,
            },
          ]
        : []
    );
}
