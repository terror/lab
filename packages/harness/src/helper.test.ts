import { builtinModels } from '@earendil-works/pi-ai/providers/all';
import type { ConversationId } from '@earendil-works/pi-durable';
import { expect, spyOn, test } from 'bun:test';

import { completeHelper, helperModels } from './helper';

test('only OpenCode is told which chat a helper works for', async () => {
  const models = builtinModels({
    authContext: { env: async () => 'foo', fileExists: async () => false },
  });

  const fetch = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(async () => new Response(null, { status: 400 }), {
      preconnect: () => undefined,
    })
  );

  for (const [provider, modelId] of [
    ['opencode-go', 'deepseek-v4.1-flash'],
    ['deepseek', 'deepseek-flash'],
  ] as const) {
    await completeHelper(models, helperModels(models, { modelId, provider }), {
      conversationId: 1 as ConversationId,
      input: 'bar',
      maxTokens: 1,
      onUsage: () => undefined,
      prompt: 'baz',
    });
  }

  const sessions = fetch.mock.calls.map(([, init]) =>
    new Headers(init?.headers).get('x-opencode-session')
  );

  fetch.mockRestore();

  expect(sessions).toEqual(['lab-1', null]);
});
