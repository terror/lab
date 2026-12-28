import type { Context } from '@earendil-works/chord/context';
import type { JsonValue } from '@earendil-works/chord/json';
import type {
  JsonObject,
  ToolExecutionApi,
  ToolExecutionResult,
} from '@earendil-works/pi-durable';
import type { FailureDetails } from '@lab/protocol/details';

export type FailureResult = ToolExecutionResult<FailureDetails>;

const INTERRUPTED =
  'Lab restarted while this was running, so it may or may not have finished. Check before running it again.';

export async function begin(api: ToolExecutionApi, context: Context) {
  if (await api.memo<true>('started', context)) {
    throw new Error(INTERRUPTED);
  }

  await api.memo('started', true, context);
}

export function text(value: string) {
  return [{ text: value, type: 'text' as const }];
}

export function failure(message: string): FailureResult {
  return {
    details: { error: { issues: [], kind: 'failed', message } },
    isError: true,
    output: text(message),
  };
}

export function listing<T>(
  items: readonly T[],
  {
    empty,
    line,
    note,
  }: { empty: string; line: (item: T) => string; note?: string }
) {
  const lines = items.map(line).join('\n') || empty;

  return text(note ? `${lines}\n\n[${note}]` : lines);
}

const PREVIEW_LENGTH = 600;

export function page(
  content: string,
  offset: number,
  length: number,
  { ending, next }: { ending?: string; next: (offset: number) => string }
) {
  const start = Math.min(offset, content.length);

  const end = Math.min(content.length, start + length);

  const passage = content.slice(start, end);

  const note =
    end < content.length
      ? `[Showing characters ${start}–${end} of ${content.length}. ${next(end)}]`
      : ending && `[End of ${ending} at character ${content.length}.]`;

  return {
    end,
    passage: passage.slice(0, PREVIEW_LENGTH),
    start,
    text: note ? `${passage}\n\n${note}` : passage,
    total: content.length,
  };
}

export async function caught<T extends JsonObject>(
  run: () => Promise<FailureResult | ToolExecutionResult<T>>
): Promise<FailureResult | ToolExecutionResult<T>> {
  try {
    return await run();
  } catch (error) {
    return failure(errorMessage(error));
  }
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function once<T extends JsonValue>(
  api: ToolExecutionApi,
  name: string,
  context: Context,
  run: () => Promise<T>
) {
  return (
    (await api.memo<T>(name, context)) ??
    (await api.memo(name, await run(), context))
  );
}
