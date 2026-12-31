import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Conversation, Extension } from '@earendil-works/pi-durable';
import { openHarness } from '@lab/harness';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { models } from '../src/models/models';

type Options = Parameters<typeof openHarness>[0];

export type Engine = Awaited<ReturnType<typeof openHarness>>;

export async function storePath() {
  return join(await mkdtemp(join(tmpdir(), 'lab-')), 'lab.sqlite');
}

export function openEngine(path: string, options: Partial<Options> = {}) {
  return openHarness({
    catalog: models,
    extensions: [],
    hiddenTools: async () => new Set(),
    modelsFor: async () => models,
    path,
    ...options,
  });
}

export function newChat(engine: Engine, add: readonly Extension[] = []) {
  return engine.createConversation(
    {
      agent: {
        extensions: { add: [...add] },
        model: {
          modelId: 'anthropic/claude-sonnet-5.5',
          provider: 'vercel-ai-gateway',
        },
      },
      ownership: { kind: 'ownerless' },
    },
    BACKGROUND_CONTEXT
  );
}

export async function toolResults(conversation: Conversation) {
  await conversation.waitForIdle(BACKGROUND_CONTEXT);

  const { items } = await conversation.entries(
    { order: 'ascending' },
    20,
    undefined,
    BACKGROUND_CONTEXT
  );

  return items.flatMap(({ model: [message] = [] }) =>
    message?.role === 'toolResult' ? [message.content] : []
  );
}
