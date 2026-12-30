import { renderWithRouter } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Changelog } from './changelog';
import type { Change } from './changes';

const changes: Change[] = [
  {
    date: '2026-12-02',
    description: 'Foo `bar`.',
    number: 3,
    title: 'Foo',
    video: 'data:video/mp4,',
  },
  { date: '2026-12-02', description: 'Bar.', number: 2, title: 'Bar' },
  { date: '2026-12-01', description: 'Baz.', number: 1, title: 'Baz' },
];

async function open() {
  const { screen } = await renderWithRouter(() => (
    <Changelog changes={changes} />
  ));

  const flasks = () =>
    screen
      .getByRole('navigation', { name: 'Days in December 2026' })
      .getByRole('link')
      .elements()
      .map((day) => [
        day.getAttribute('aria-label'),
        day.querySelector<SVGGElement>('g:last-child')?.style.clipPath,
      ]);

  return { flasks, screen };
}

test('searching keeps the matching changes and drains the other days', async () => {
  const { flasks, screen } = await open();

  expect(flasks()).toEqual([
    ['December 1, 1 change', 'inset(42.8571% 0px 0px)'],
    ['December 2, 2 changes', 'inset(0% 0px 0px)'],
  ]);

  const search = screen.getByRole('textbox', { name: 'Search changes' });

  await search.fill('baz');

  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent('1 change');

  expect(flasks()).toEqual([
    ['December 1, 1 change', 'inset(42.8571% 0px 0px)'],
  ]);

  await search.fill('qux');

  await expect.element(screen.getByText('No matches')).toBeVisible();
});

test('a video that doesn’t load can be retried', async () => {
  const { screen } = await open();

  await screen.getByRole('button', { name: 'Watch: Foo' }).click();

  await expect
    .element(screen.getByText('Couldn’t load the video.'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Retry' }).click();
  await screen.getByRole('button', { name: 'Close' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Watch: Foo' }))
    .toBeVisible();
});
