import { renderWithQuery } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { ComposerQuotes } from './composer-quotes';

test('a quote in the message box leaves out its formatting', async () => {
  const { screen } = await renderWithQuery(
    <ComposerQuotes onQuotesChange={vi.fn()} quotes={['**foo**']} />
  );

  expect(screen.container.textContent).toBe('foo');
});
