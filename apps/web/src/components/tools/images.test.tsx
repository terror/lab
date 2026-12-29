import { renderWithQuery } from '@/test/helpers';
import { expect, test } from 'vitest';

import { toolRenderer } from './registry';

function inline(details: unknown) {
  return toolRenderer('mcp__foo__bar').inline?.({
    active: false,
    args: {},
    callId: 'foo',
    details,
    history: [],
    output: '',
  });
}

function image(name: string) {
  return { mimeType: 'image/png', name, size: 1, uploadId: name };
}

test('a connector shows the images it returned and nothing without any', async () => {
  const { screen } = await renderWithQuery(
    inline({ images: [image('foo'), image('bar')] })
  );

  expect({
    images: [...screen.container.querySelectorAll('img')].map(({ alt }) => alt),
    none: inline({}),
  }).toEqual({ images: ['foo', 'bar'], none: undefined });
});
