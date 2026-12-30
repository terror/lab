import type { Context } from '@earendil-works/chord/context';
import {
  CODEMODE_OPTIONS_PREFIX,
  type CodemodeRunOptions,
  CodemodeSandbox,
  type CodemodeSandboxOptions,
  parseCodemodeSource,
} from '@earendil-works/pi-codemode';
import {
  type ToolExecutionApi,
  type ToolExecutionResult,
  type ToolPark,
  defineExtension,
  section,
} from '@earendil-works/pi-durable';
import {
  CODEMODE_TOOL_NAME,
  createCodemodeTool,
} from '@earendil-works/pi-durable/codemode';
import { readDetails } from '@lab/protocol/details';

import { templates } from '../prompts';
import { QuestionsDoc, scriptApprovals } from './host-input';
import { once } from './results';

const MAX_TIMEOUT_MS = 15 * 60 * 1000;

const MEMORY_LIMIT_BYTES = 128 * 1024 * 1024;

const SCRIPTS = 4;

const TIMEOUT_MS = 5 * 60 * 1000;

export function workerSlots(limit: number) {
  let running = 0;

  return () => {
    if (running >= limit) {
      throw new Error('Too many scripts are running. Try again once one ends.');
    }

    running += 1;

    return () => {
      running -= 1;
    };
  };
}

export class DeadlineSandbox extends CodemodeSandbox {
  readonly #maxTimeoutMs: number;
  readonly #timeoutMs: number;

  constructor(
    options: CodemodeSandboxOptions & {
      maxTimeoutMs: number;
      timeoutMs: number;
    }
  ) {
    super(options);
    this.#maxTimeoutMs = options.maxTimeoutMs;
    this.#timeoutMs = options.timeoutMs;
  }

  override start(code: string, options: CodemodeRunOptions) {
    return super.start(code, {
      ...options,
      timeoutMs: Math.min(
        options.timeoutMs ?? this.#timeoutMs,
        this.#maxTimeoutMs
      ),
    });
  }
}

const acquireWorker = workerSlots(SCRIPTS);

function scriptTool(timeoutMs: number) {
  return createCodemodeTool({
    models: false,
    sandbox: new DeadlineSandbox({
      acquireWorker,
      maxTimeoutMs: MAX_TIMEOUT_MS,
      memoryLimitBytes: MEMORY_LIMIT_BYTES,
      timeoutMs,
    }),
  });
}

const script = scriptTool(TIMEOUT_MS);

function limited(source: string) {
  const { code, options } = parseCodemodeSource(source);

  if (options.timeoutMs === undefined) {
    return { source, tool: script };
  }

  const rest = JSON.stringify({ max_output_tokens: options.maxOutputTokens });

  return {
    source: `${CODEMODE_OPTIONS_PREFIX} ${rest}${code}`,
    tool: scriptTool(options.timeoutMs),
  };
}

async function withApprovals(
  api: ToolExecutionApi,
  context: Context,
  run: () => Promise<ToolExecutionResult | ToolPark>
) {
  const read = async () => {
    const doc = await api.snapshot(QuestionsDoc, api.conversationId, context);

    return doc ? scriptApprovals(doc, api.callId) : [];
  };

  const update = async () => {
    const approvals = await read();

    if (approvals.length > 0) {
      await api.details({ approvals }, context);
    }
  };

  let published = Promise.resolve();

  const publish = () => {
    published = published.catch(() => undefined).then(update);

    return published;
  };

  await api.commit(async (tx) => {
    await tx.doc(QuestionsDoc, api.conversationId);
  }, context);

  await publish();

  const watch = await api.watchDoc(QuestionsDoc, api.conversationId, context);

  watch?.start(() => publish().catch(() => undefined));

  const result = await run().finally(() => watch?.stop());

  if (result.kind) {
    await publish();

    return result;
  }

  const approvals = await once(api, 'approvals', context, read);

  if (approvals.length === 0) {
    return result;
  }

  await api.commit(async (tx) => {
    const { requests = {} } = await tx.doc(QuestionsDoc, api.conversationId);

    for (const { callId } of approvals) {
      delete requests[callId];
    }
  }, context);

  return {
    ...result,
    details: { ...readDetails('codemode', result.details), approvals },
  };
}

const run: typeof script = {
  ...script,
  execute: ({ code }, api, context) =>
    withApprovals(api, context, async () => {
      const { source, tool } = limited(code);

      return tool.execute({ code: source }, api, context);
    }),
};

export const codemode = defineExtension({
  name: CODEMODE_TOOL_NAME,
  sections: [
    section('codemode', ({ agent }) =>
      templates.codemode({
        tools: agent.callable
          .filter(({ deferred }) => !deferred)
          .map(({ name }) => name)
          .join(', '),
      })
    ),
  ],
  tools: [run],
});
