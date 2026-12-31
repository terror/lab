import { renderWithQuery, stubPreferences } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { loadMaths } from './load-maths';
import { Markdown } from './markdown';

vi.mock('@streamdown/math', () => {
  throw new Error('foo');
});

test('a message keeps its formatting when formulas can’t load', async () => {
  stubPreferences();

  const { screen } = await renderWithQuery(
    <Markdown streaming={false}>**foo** $$bar$$</Markdown>
  );

  await loadMaths();

  await expect
    .element(screen.getByRole('paragraph'))
    .toHaveTextContent('foo $$bar$$');
});
