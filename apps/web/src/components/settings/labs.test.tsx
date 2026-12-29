import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test } from 'vitest';

import { Labs } from './labs';

test('a flag saves to the account', async () => {
  const fetch = stubFetch(() =>
    Response.json({ preferences: defaultPreferences })
  );

  const { screen } = await renderWithQuery(<Labs />);

  await screen.getByRole('switch', { name: /^Words for replies/ }).click();

  await expect
    .poll(() => sent(fetch, 'PATCH'))
    .toEqual([
      ['PATCH', '/api/preferences', JSON.stringify({ flags: { words: true } })],
    ]);
});
