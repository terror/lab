import { expect, test } from 'bun:test';

import { modelMaker, plainName } from './maker';

function named(id: string, name: string, provider: string) {
  return [modelMaker({ id, name, provider }), plainName(name)];
}

test('a model goes by who made it, whoever serves it', () => {
  expect([
    named('z-ai/glm-5.3-flash', 'Z.ai: GLM 5.3 Flash', 'openrouter'),
    named('~anthropic/claude-opus-latest', 'Anthropic: Foo', 'openrouter'),
    named('alibaba/qwen-3-14b', 'Qwen3-14B', 'vercel-ai-gateway'),
    named('accounts/fireworks/models/foo', 'DeepSeek V4', 'fireworks'),
    named('claude-opus-5.5', 'Claude Opus 5.5', 'opencode'),
    named('auto', 'Auto', 'openrouter'),
  ]).toEqual([
    ['zai', 'GLM 5.3 Flash'],
    ['anthropic', 'Foo'],
    ['qwen', 'Qwen3-14B'],
    ['deepseek', 'DeepSeek V4'],
    ['anthropic', 'Claude Opus 5.5'],
    ['openrouter', 'Auto'],
  ]);
});
