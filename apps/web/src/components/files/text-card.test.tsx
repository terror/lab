import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { TextCard } from './text-card';

test('a table opens from its card', async () => {
  stubFetch(() => new Response('foo,bar\n1,2'));

  const { screen } = await renderWithQuery(
    <TextCard name='foo.csv' uploadId='baz' />
  );

  await screen.getByRole('button', { name: 'Open foo.csv' }).click();

  const dialog = screen.getByRole('dialog', { name: 'foo.csv' });

  await expect.element(dialog.getByRole('table')).toBeVisible();

  expect(
    [...dialog.element().querySelectorAll('th, td')].map(
      ({ textContent }) => textContent
    )
  ).toEqual(['foo', 'bar', '1', '2']);
});

test('a file that others can’t read yet shows a moment later', async () => {
  const responses = [new Response(null, { status: 404 })];

  stubFetch(() => responses.pop() ?? new Response('foo'));

  const { screen } = await renderWithQuery(
    <TextCard name='bar.txt' uploadId='baz' />
  );

  await expect
    .element(screen.getByText('foo'), { timeout: 5_000 })
    .toBeVisible();
});
