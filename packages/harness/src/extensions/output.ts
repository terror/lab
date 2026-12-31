import { type Context, awaitWithContext } from '@earendil-works/chord/context';
import { contentText } from '@earendil-works/pi-ai';
import { calculateContextTokens } from '@earendil-works/pi-ai/utils/estimate';
import {
  type Extension,
  LiveDoc,
  type Registry,
  type ToolExecutionApi,
  type ToolExecutionResult,
  defineExtension,
} from '@earendil-works/pi-durable';
import { int, obj, opt, str } from '@earendil-works/pi-schema';
import { ANSWER_TOKENS } from '@lab/protocol/schemas';

import { pages } from '../pages';
import { conversationDoc } from './docs';
import { failure, page } from './results';
import { readTool } from './tool';

export const TOOL_OUTPUT_LENGTH = 100_000;

const OUTPUT_LIMIT = 120_000;

const SMALL_OUTPUT = 2_000;

const BATCH_CHARS_PER_TOKEN = 2;

const FREE_CHARS_PER_TOKEN = 3;

const PAGE = 50;

const STORED_OUTPUTS = 20;

const STORED_LENGTH = 5_000_000;

const STORED_TOTAL = 10_000_000;

const OutputDoc = conversationDoc<{ outputs: Record<string, string> }>(
  'lab.output',
  () => ({ outputs: {} })
);

function newest(outputs: readonly [callId: string, text: string][]) {
  let room = STORED_TOTAL;

  return outputs
    .slice(-STORED_OUTPUTS)
    .toReversed()
    .filter(([, text]) => {
      room -= text.length;

      return room >= 0;
    })
    .toReversed();
}

function usedTokens(api: ToolExecutionApi, context: Context) {
  return api.commit(async (tx) => {
    for await (const items of pages((cursor) =>
      tx.scanEntries({ conversationId: api.conversationId }, PAGE, cursor)
    )) {
      const tokens = items
        .flatMap(({ model }) => model ?? [])
        .map((message) =>
          message.role === 'assistant'
            ? calculateContextTokens(message.usage)
            : 0
        )
        .find((count) => count > 0);

      if (tokens) {
        return tokens;
      }
    }

    return 0;
  }, context);
}

async function outputRoom(api: ToolExecutionApi, context: Context) {
  const [{ model }, live] = await Promise.all([
    api.agent(context),
    api.snapshot(LiveDoc, api.conversationId, context),
  ]);

  const batch = live?.tools ?? [];

  const contextWindow =
    model && api.models.getModel(model.provider, model.modelId)?.contextWindow;

  if (!contextWindow || !batch.some(({ callId }) => callId === api.callId)) {
    return OUTPUT_LIMIT;
  }

  const free = contextWindow - (await usedTokens(api, context)) - ANSWER_TOKENS;

  const share = Math.floor(
    Math.min(
      contextWindow * BATCH_CHARS_PER_TOKEN,
      free * FREE_CHARS_PER_TOKEN
    ) / batch.length
  );

  return Math.max(SMALL_OUTPUT, Math.min(OUTPUT_LIMIT, share));
}

function stored(text: string, callId: string, offset: number, room: number) {
  const length = Math.floor((room * TOOL_OUTPUT_LENGTH) / OUTPUT_LIMIT);

  return page(text, offset, length, {
    ending: 'output',
    next: (end) =>
      `Call tool_output_read with call_id "${callId}" and offset ${end} to read more.`,
  });
}

export async function limitOutput(
  result: ToolExecutionResult,
  api: ToolExecutionApi,
  context: Context
) {
  const text = result.output ? contentText(result.output, '\n\n') : '';

  if (!result.output || text.length <= SMALL_OUTPUT) {
    return result;
  }

  const room = await outputRoom(api, context);

  if (text.length <= room) {
    return result;
  }

  await api.commit(async (tx) => {
    const doc = await tx.doc(OutputDoc, api.conversationId);

    doc.outputs = Object.fromEntries(
      newest([
        ...Object.entries(doc.outputs),
        [api.callId, text.slice(0, STORED_LENGTH)],
      ])
    );
  }, context);

  const images = result.output.filter((part) => part.type !== 'text');

  return {
    ...result,
    output: [
      { text: stored(text, api.callId, 0, room).text, type: 'text' as const },
      ...images,
    ],
  };
}

const toolOutputRead = readTool({
  name: 'tool_output_read',
  parameters: obj({
    call_id: str({
      description: 'The call id named in the note.',
      maxLength: 200,
      minLength: 1,
    }),
    offset: opt(
      int({ description: 'Character offset to read from.', minimum: 0 })
    ),
  }),
  execute: async (args, api, context) => {
    const doc = await api.snapshot(OutputDoc, api.conversationId, context);

    const text = doc?.outputs[args.call_id];

    if (text === undefined) {
      return failure('No stored output has that call id.');
    }

    const shown = stored(
      text,
      args.call_id,
      args.offset ?? 0,
      await outputRoom(api, context)
    );

    const { end, start, total } = shown.details;

    return {
      details: { end, start, total },
      output: [{ text: shown.text, type: 'text' as const }],
    };
  },
});

export const output = defineExtension({
  name: 'lab.output',
  tools: [toolOutputRead],
});

const outputLimits = {
  maxBytes: 4 * 1024 * 1024,
  maxLines: Number.MAX_SAFE_INTEGER,
};

function ownLimits(extension: Extension): Extension {
  return {
    ...extension,
    tools: extension.tools?.map((tool) => ({
      ...tool,
      execute: async (args, api, context) => {
        context.abortSignal?.throwIfAborted();

        const result = await awaitWithContext(
          tool.execute(args, api, context),
          context
        );

        return result.kind ? result : limitOutput(result, api, context);
      },
      outputLimits,
    })),
  };
}

export function installExtension(registry: Registry, extension: Extension) {
  const limited = ownLimits(extension);

  registry.install(limited);

  return limited;
}
