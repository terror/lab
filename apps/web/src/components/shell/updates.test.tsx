import {
  changelogQueryOptions,
  loadedVersionQueryOptions,
} from '@/lib/data/version';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import type { Change } from '@lab/protocol/changelog';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { Updates } from './updates';

const KEY = 'lab:foo:seen-changes';

function change(date: string, number: number): Change {
  return { date, description: 'Bar.', number, title: `Foo ${number}` };
}

function stored(): unknown {
  return JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
}

async function open(
  changes: Change[],
  seen?: { date: string; numbers: number[] }
) {
  window.localStorage.setItem(KEY, JSON.stringify(seen ?? null));

  stubFetch(() => Response.json({ version: 'foo' }));

  const client = new QueryClient();

  client.setQueryData(loadedVersionQueryOptions.queryKey, { version: 'foo' });
  client.setQueryData(changelogQueryOptions(seen?.date).queryKey, changes);

  const { screen } = await renderWithQuery(<Updates />, client);

  const links = () =>
    screen
      .getByRole('link')
      .elements()
      .map((link) => [link.textContent, link.getAttribute('href')]);

  return { links, screen };
}

test('changes since the last visit are listed until the list is closed', async () => {
  const { links, screen } = await open(
    [
      change('2026-12-02', 2),
      change('2026-12-01', 5),
      change('2026-12-01', 4),
      change('2026-12-01', 3),
    ],
    { date: '2026-12-01', numbers: [4] }
  );

  expect(links()).toEqual([
    ['Foo 2', '/changelog#2'],
    ['Foo 5', '/changelog#5'],
    ['Foo 3', '/changelog#3'],
  ]);

  await screen.getByRole('button', { name: 'Done' }).click();

  await expect.poll(links).toEqual([]);

  expect(stored()).toEqual({ date: '2026-12-02', numbers: [2] });
});

test('a long list ends with a link to every change', async () => {
  const { links } = await open(
    Array.from({ length: 21 }, (_, index) => change('2026-12-02', 21 - index)),
    { date: '2026-12-01', numbers: [] }
  );

  expect(links()).toEqual([
    ...Array.from({ length: 20 }, (_, index) => [
      `Foo ${21 - index}`,
      `/changelog#${21 - index}`,
    ]),
    ['Show all changes', '/changelog'],
  ]);
});

test('somebody new starts from the newest changes', async () => {
  const { links } = await open([
    change('2026-12-02', 3),
    change('2026-12-02', 1),
  ]);

  await expect.poll(stored).toEqual({ date: '2026-12-02', numbers: [3, 1] });

  expect(links()).toEqual([]);
});

test('a tab behind the latest changes leaves what was seen alone', async () => {
  const seen = { date: '2026-12-02', numbers: [3, 2] };

  const { links } = await open([change('2026-12-02', 2)], seen);

  expect({ links: links(), seen: stored() }).toEqual({ links: [], seen });
});
