import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call } from '../../test/client';
import { defaultLevel, models } from './models';

test('models from configured providers are listed', async () => {
  const { body } = await call(await signIn(), 'GET', '/models');

  expect({ default: body.default, model: body.models[0] }).toEqual({
    default: {
      id: 'anthropic/claude-sonnet-5.5',
      provider: 'vercel-ai-gateway',
    },
    model: {
      contextWindow: 128_000,
      defaultLevel: 'off',
      id: 'alibaba/qwen3-coder',
      maker: 'qwen',
      name: 'alibaba/qwen3-coder',
      provider: 'vercel-ai-gateway',
      providerName: 'vercel-ai-gateway',
      thinkingLevels: ['off'],
    },
  });
});

function level(provider: string, id: string) {
  const model = models.getModel(provider, id);

  return model && defaultLevel(model);
}

test('a model without a chosen level reports how much it really thinks', () => {
  expect([
    level('anthropic', 'claude-haiku-5-5'),
    level('anthropic', 'claude-sonnet-5-5'),
    level('google', 'gemini-3.5-flash-lite'),
    level('openai', 'gpt-6-astra'),
    level('openai', 'gpt-6-luna'),
  ]).toEqual(['off', 'high', 'minimal', 'medium', 'off']);
});

function compat(id: string): unknown {
  return models.getModel('opencode-go', id)?.compat;
}

test('OpenAI models on OpenCode keep optional tool parameters optional', () => {
  expect([compat('gpt-6-luna'), compat('grok-4.7')]).toEqual([
    {
      sessionAffinityFormat: 'openai-nosession',
      supportsAdditionalTools: true,
      supportsMidConvoSystemMessages: true,
      supportsStrictMode: true,
    },
    { sessionAffinityFormat: 'openai-nosession' },
  ]);
});

test('models are sorted newest first within each provider', async () => {
  const { body } = await call(await signIn(), 'GET', '/models');

  expect(body.models.map(({ id }: { id: string }) => id)).toEqual([
    'alibaba/qwen3-coder',
    'anthropic/claude-sonnet-5.5',
    'anthropic/claude-haiku-5.5',
  ]);
});
