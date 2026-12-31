import { preferencesQueryOptions } from '@/lib/data/preferences';
import { renderHookWithQuery, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { QueryClient } from '@tanstack/react-query';
import { expect, test } from 'vitest';

import { useCapabilities, useStarters } from './capabilities';
import { removeProviderKey, useProviderUpdate } from './providers';

test('the catalog takes what was tried from the server and the palette from the ledger', async () => {
  stubFetch(() =>
    Response.json({
      tried: {
        apps: true,
        branches: false,
        helpers: true,
        images: false,
        plan: false,
        schedules: true,
      },
    })
  );

  const client = new QueryClient();

  client.setQueryData(preferencesQueryOptions.queryKey, {
    ...defaultPreferences,
    hints: ['palette'],
  });

  const { result } = await renderHookWithQuery(
    () => useCapabilities()?.map(({ id, tried }) => [id, tried]),
    client
  );

  await expect
    .poll(() => result.current)
    .toEqual([
      ['apps', true],
      ['schedules', true],
      ['images', false],
      ['helpers', true],
      ['plan', false],
      ['branches', false],
      ['palette', true],
    ]);
});

test('a change to the providers changes what is offered', async () => {
  let images = true;

  stubFetch((_, init) => {
    if (init?.method === 'DELETE') {
      images = false;

      return new Response(null, { status: 204 });
    }

    return Response.json({ ready: { images, web: false }, tried: {} });
  });

  const { result } = await renderHookWithQuery(() => ({
    labels: useStarters().map(({ label }) => label),
    remove: useProviderUpdate(() => removeProviderKey('foo')),
  }));

  await expect.poll(() => result.current.labels).toContain('Draw something');

  await result.current.remove.mutateAsync();

  await expect
    .poll(() => result.current.labels)
    .not.toContain('Draw something');
});
