import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { LocalModels } from './local-models';

test('testing a local model says whether it works with Lab', async () => {
  const trials = [
    { kind: 'ready', seconds: 55 },
    { kind: 'ready', seconds: 180 },
    { kind: 'toolless' },
    { kind: 'small_context' },
    { kind: 'slow' },
    { kind: 'failed', message: 'baz' },
  ];

  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/models'
      ? Response.json({
          default: null,
          models: [
            { id: 'foo', name: 'Foo', provider: 'local' },
            { id: 'bar', name: 'Bar', provider: 'groq' },
          ],
        })
      : Response.json(trials.shift())
  );

  const { screen } = await renderWithQuery(<LocalModels onClose={() => {}} />);

  for (const verdict of [
    'Works with Lab. The first answer in a chat takes about 55 seconds, and later ones are quicker.',
    'Works with Lab. The first answer in a chat takes about 3 minutes, and later ones are quicker.',
    'It answers but didn’t use a tool when asked, so most of Lab won’t work with it.',
    'Its context length is set below 32,000 tokens, which is too little for Lab.',
    'Too slow for Lab here. It didn’t finish within 5 minutes.',
    'baz',
  ]) {
    await screen.getByRole('button', { name: 'Test Foo' }).click();

    await expect.element(screen.getByRole('status')).toHaveTextContent(verdict);
  }

  expect(sent(fetch, 'POST')[0]).toEqual([
    'POST',
    '/api/providers/local/try',
    JSON.stringify({ id: 'foo' }),
  ]);
});
