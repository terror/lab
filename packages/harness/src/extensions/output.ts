import type { Context } from '@earendil-works/chord/context';
import { contentText } from '@earendil-works/pi-ai';
import {
  type Extension,
  type ToolExecutionApi,
  type ToolExecutionResult,
  defineExtension,
} from '@earendil-works/pi-durable';
import { int, obj, opt, str } from '@earendil-works/pi-schema';

import { conversationDoc } from './docs';
import { failure, page } from './results';
import { readTool } from './tool';

export const TOOL_OUTPUT_LENGTH = 100_000;

const OUTPUT_LIMIT = 120_000;

const STORED_OUTPUTS = 20;

const STORED_LENGTH = 5_000_000;

const OutputDoc = conversationDoc<{ outputs: Record<string, string> }>(
  'lab.output',
  () => ({ outputs: {} })
);

function stored(text: string, callId: string, offset: number) {
  return page(text, offset, TOOL_OUTPUT_LENGTH, {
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

  if (!result.output || text.length <= OUTPUT_LIMIT) {
    return result;
  }

  await api.commit(async (tx) => {
    const doc = await tx.doc(OutputDoc, api.conversationId);

    const kept = Object.entries(doc.outputs).slice(-(STORED_OUTPUTS - 1));

    doc.outputs = Object.fromEntries([
      ...kept,
      [api.callId, text.slice(0, STORED_LENGTH)],
    ]);
  }, context);

  const images = result.output.filter((part) => part.type !== 'text');

  return {
    ...result,
    output: [
      { text: stored(text, api.callId, 0).text, type: 'text' as const },
      ...images,
    ],
  };
}

const toolOutputRead = readTool({
  name: 'tool_output_read',
  description:
    'Read more of a tool result that was too long to show in full, using the call id from its note.',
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

    const shown = stored(text, args.call_id, args.offset ?? 0);

    return {
      details: { end: shown.end, start: shown.start, total: shown.total },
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

export function ownLimits(extension: Extension): Extension {
  return {
    ...extension,
    tools: extension.tools?.map((tool) => ({
      ...tool,
      execute: async (args, api, context) =>
        limitOutput(await tool.execute(args, api, context), api, context),
      outputLimits,
    })),
  };
}
