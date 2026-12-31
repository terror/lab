import { stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { OfficePages } from './office-pages';

const picture =
  'data:image/gif;base64,R0lGODlhAQABAPAAAP8AAAAAACH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==';

vi.mock('@/lib/data/uploads', () => ({
  uploadPageUrl: (_: string, page: number) => (page < 3 ? picture : 'data:,'),
}));

test('pages appear until there are no more, and a failed one can be tried again', async () => {
  const fetch = stubFetch(
    () => new Response(null, { status: 404 })
  ).mockResolvedValueOnce(new Response(null, { status: 500 }));

  const screen = await render(
    <OfficePages fallback='bar' name='foo' uploadId='baz' />
  );

  await screen.getByRole('button', { name: 'Retry' }).click();

  await expect.poll(() => fetch.mock.calls.length).toBe(2);

  await expect
    .poll(() =>
      [...screen.container.querySelectorAll('img')].map(({ alt }) => alt)
    )
    .toEqual(['Page 1', 'Page 2']);

  expect(screen.getByRole('button', { name: 'Retry' }).query()).toBeNull();
});
