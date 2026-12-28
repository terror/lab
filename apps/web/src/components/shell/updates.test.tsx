import {
  changelogQueryOptions,
  latestVersionQueryOptions,
  loadedVersionQueryOptions,
} from '@/lib/data/version';
import { fetchedPaths, renderWithQuery, stubFetch } from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { Updates } from './updates';

test('a tab behind the latest deploy leaves the seen version alone', async () => {
  window.localStorage.setItem(
    'lab:foo:seen-version',
    JSON.stringify('bbbbbbb')
  );

  const fetch = stubFetch(({ pathname }) =>
    pathname.endsWith('/changelog')
      ? Response.json({ entries: [], version: 'bbbbbbb' })
      : Response.json({ version: 'bbbbbbb' })
  );

  const client = new QueryClient();

  client.setQueryData(loadedVersionQueryOptions.queryKey, {
    version: 'aaaaaaa',
  });

  await renderWithQuery(<Updates />, client);

  await expect
    .poll(() => client.getQueryData(latestVersionQueryOptions.queryKey))
    .toEqual({ version: 'bbbbbbb' });

  expect({
    changelog: fetchedPaths(fetch).some((path) => path.endsWith('/changelog')),
    seen: window.localStorage.getItem('lab:foo:seen-version'),
  }).toEqual({ changelog: false, seen: JSON.stringify('bbbbbbb') });
});

test('a tab that has not heard of the latest deploy leaves the seen version alone', async () => {
  window.localStorage.setItem(
    'lab:foo:seen-version',
    JSON.stringify('bbbbbbb')
  );

  stubFetch(() => Response.json({ version: 'aaaaaaa' }));

  const client = new QueryClient();

  for (const { queryKey } of [
    latestVersionQueryOptions,
    loadedVersionQueryOptions,
  ]) {
    client.setQueryData(queryKey, { version: 'aaaaaaa' });
  }

  client.setQueryData(changelogQueryOptions('bbbbbbb').queryKey, {
    entries: [],
    version: 'bbbbbbb',
  });

  await renderWithQuery(<Updates />, client);

  expect(window.localStorage.getItem('lab:foo:seen-version')).toBe(
    JSON.stringify('bbbbbbb')
  );
});
