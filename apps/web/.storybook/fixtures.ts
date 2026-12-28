import type { InferResponseType } from 'hono/client';

import type { client } from '../src/lib/data/client';

type Catalog = InferResponseType<typeof client.models.$get, 200>;

type Model = Catalog['models'][number];

const levels: Model['thinkingLevels'] = [
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

function model(
  provider: string,
  providerName: string,
  id: string,
  name: string
): Model {
  return {
    contextWindow: 1_000_000,
    defaultLevel: 'off',
    id,
    maker: provider,
    name,
    provider,
    providerName,
    thinkingLevels: levels,
  };
}

export const catalog: Catalog = {
  default: { id: 'claude-sonnet-5.5', provider: 'anthropic' },
  limited: false,
  models: [
    model('anthropic', 'Anthropic', 'claude-opus-5.5', 'Claude Opus 5.5'),
    model('anthropic', 'Anthropic', 'claude-sonnet-5.5', 'Claude Sonnet 5.5'),
    model('anthropic', 'Anthropic', 'claude-haiku-5.5', 'Claude Haiku 5.5'),
    model('openai', 'OpenAI', 'gpt-5.5', 'GPT-5.5'),
    model('openai', 'OpenAI', 'gpt-5.5-pro', 'GPT-5.5 Pro'),
  ],
};

export const longCatalog: Catalog = {
  ...catalog,
  models: [
    ...catalog.models,
    ...Array.from({ length: 12 }, (_, index) =>
      model('openrouter', 'OpenRouter', `foo/bar-${index}`, `Bar ${index}`)
    ),
  ],
};
