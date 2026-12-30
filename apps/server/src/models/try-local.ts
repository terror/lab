import type {
  AssistantMessage,
  SimpleStreamOptions,
  Tool,
} from '@earendil-works/pi-ai';
import { helperOptions, int, obj } from '@lab/harness';
import { SMALL_CONTEXT } from '@lab/protocol/failure';
import { LOCAL } from '@lab/protocol/local';

import { found } from '../http/found';
import { models } from './models';

const TIMEOUT_MS = 5 * 60_000;

const TOOL_TOKENS = 1_000;

const PROMPT_TOKENS = 15_000;

const SAMPLE_WORDS = 1_500;

export type LocalTrial =
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; seconds: number }
  | { kind: 'slow' }
  | { kind: 'small_context' }
  | { kind: 'toolless' };

const add: Tool = {
  description: 'Add two whole numbers.',
  name: 'add',
  parameters: obj({ a: int(), b: int() }),
};

function sample() {
  return Array.from({ length: SAMPLE_WORDS }, () =>
    Math.random().toString(36).slice(2, 6)
  ).join(' ');
}

function problem({
  errorMessage = 'The model couldn’t answer.',
  stopReason,
}: AssistantMessage): LocalTrial | undefined {
  if (stopReason === 'aborted') {
    return { kind: 'slow' };
  }

  if (stopReason !== 'error') {
    return undefined;
  }

  return errorMessage.includes(SMALL_CONTEXT)
    ? { kind: 'small_context' }
    : { kind: 'failed', message: errorMessage };
}

export async function tryLocal(
  id: string,
  timeout = TIMEOUT_MS
): Promise<LocalTrial> {
  const model = found(models.getModel(LOCAL, id), 'Model not found');

  const signal = AbortSignal.timeout(timeout);

  const ask = (content: string, tools: Tool[], options: SimpleStreamOptions) =>
    models.completeSimple(
      model,
      { messages: [{ content, role: 'user', timestamp: Date.now() }], tools },
      { ...options, signal }
    );

  const called = await ask(
    'Use the add tool to add 2 and 3.',
    [add],
    helperOptions(model, TOOL_TOKENS)
  );

  const stopped = problem(called);

  if (stopped) {
    return stopped;
  }

  if (!called.content.some((part) => part.type === 'toolCall')) {
    return { kind: 'toolless' };
  }

  const started = performance.now();

  const read = await ask(sample(), [], { maxTokens: 1 });

  const elapsed = (performance.now() - started) / 1000;

  return (
    problem(read) ?? {
      kind: 'ready',
      seconds: Math.ceil(
        (elapsed * PROMPT_TOKENS) / Math.max(read.usage.input, SAMPLE_WORDS)
      ),
    }
  );
}
