import { type HighlightResult, code } from '@streamdown/code';
import { expect, test, vi } from 'vitest';

import { createCodePlugin } from './code-plugin';

test('finished code is highlighted in the background once', async () => {
  const here = vi.spyOn(code, 'highlight');

  const plugin = createCodePlugin();

  const callback = vi.fn<(result: HighlightResult) => void>();

  const highlight = () =>
    plugin.highlight(
      { code: 'let foo;', language: 'ts', themes: plugin.getThemes() },
      callback
    );

  const first = highlight();

  await expect
    .poll(() => callback.mock.calls, { timeout: 10_000 })
    .toHaveLength(1);

  const result = callback.mock.calls[0]?.[0];

  expect({
    first,
    here: here.mock.calls,
    second: highlight(),
    words: result?.tokens.flat().map(({ content }) => content),
  }).toEqual({
    first: null,
    here: [],
    second: result,
    words: ['let', ' foo;'],
  });
});
