import { createModels, fauxProvider } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { smallModels } from './window';

test('chats with small models are compacted to fit them', () => {
  const models = createModels();

  models.setProvider(
    fauxProvider({
      models: [
        { contextWindow: 32_768, id: 'foo' },
        { contextWindow: 100_000, id: 'bar' },
        { contextWindow: 128_000, id: 'baz' },
      ],
      provider: 'faux',
    }).provider
  );

  expect(smallModels(models)).toEqual({
    'faux/bar': {
      backgroundTokens: 12_500,
      keepRecentTokens: 12_500,
      reserveTokens: 16_384,
    },
    'faux/foo': {
      backgroundTokens: 4096,
      keepRecentTokens: 4096,
      reserveTokens: 8192,
    },
  });
});
