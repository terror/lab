import { Toaster } from '@/components/ui/sonner';
import { usePins } from '@/lib/data/app-pins';
import { artifactCalls } from '@/lib/data/artifact-calls';
import { preferencesQueryOptions } from '@/lib/data/preferences';
import {
  renderHookWithQuery,
  renderWithQuery,
  renderWithRouter,
  sent,
  stubFetch,
} from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { QueryClient } from '@tanstack/react-query';
import { act } from 'react';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { AppLink, AppProjectMenu, useAppStatus } from './artifact-apps';

function Apps() {
  const apps = usePins(2);

  return apps.data?.map((app) => <AppLink key={app.artifactId} app={app} />);
}

function save() {
  return artifactCalls(1, 'foo')(
    'store.set',
    { key: 'bar', value: 'baz' },
    false
  );
}

async function saveWith(hints: string[]) {
  const client = new QueryClient();

  const server = { ...defaultPreferences, hints };

  client.setQueryData(preferencesQueryOptions.queryKey, server);

  stubFetch((url) => {
    if (url.pathname === '/api/preferences/hints') {
      server.hints = [...server.hints, 'first-save'];

      return Response.json({ fresh: true, preferences: server });
    }

    if (url.pathname === '/api/preferences') {
      return Response.json({ preferences: server });
    }

    return new Response(null, { status: 204 });
  });

  const statuses: (string | undefined)[] = [];

  const { result } = await renderHookWithQuery(() => {
    const status = useAppStatus(1, 'foo');

    if (statuses.at(-1) !== status.status) {
      statuses.push(status.status);
    }

    return status;
  }, client);

  await save();

  return { result, statuses };
}

test('a save reads Saved once the account has saved before', async () => {
  const { result } = await saveWith(['first-save']);

  await expect
    .poll(() => result.current)
    .toEqual({
      asking: false,
      status: 'Saved',
    });
});

test('saves keep quiet until ten seconds pass without one after a Saved', async () => {
  vi.useFakeTimers();

  try {
    const { statuses } = await saveWith(['first-save']);

    await act(() => vi.advanceTimersByTime(1500));

    for (let step = 0; step < 3; step++) {
      await act(save);

      await act(() => vi.advanceTimersByTime(5000));
    }

    await act(() => vi.advanceTimersByTime(5000));

    await act(save);

    expect(statuses).toEqual(['Saved', undefined, 'Saved']);
  } finally {
    vi.useRealTimers();
  }
});

test('the first save on an account says it will be here next time, without a plain Saved first', async () => {
  await page.viewport(1280, 720);

  const { result, statuses } = await saveWith([]);

  await expect
    .poll(() => result.current)
    .toEqual({
      asking: false,
      status: 'Saved. It’ll be here next time.',
    });

  expect(statuses).toEqual(['Saved. It’ll be here next time.']);
});

test('an app in a project links to its page, marked when updated since last opened', async () => {
  stubFetch(() =>
    Response.json({
      pins: [
        {
          artifactId: 'foo',
          conversationId: 1,
          projectId: 2,
          seenVersion: 1,
          title: 'bar',
          version: 2,
        },
      ],
    })
  );

  const { screen } = await renderWithRouter(Apps);

  const link = screen.getByRole('link');

  await expect.element(link).toHaveAttribute('href', '/apps/1/foo');

  expect([
    link.element().textContent,
    screen.container
      .querySelector('[data-slot=dot]')
      ?.getAttribute('data-tone'),
  ]).toEqual(['barUpdated', 'attention']);
});

test('taking an app out of its project can be undone, and picking the same project does nothing', async () => {
  const fetch = stubFetch((_, init) =>
    init?.method === 'GET'
      ? Response.json({
          pins: [{ artifactId: 'foo', conversationId: 1, projectId: 2 }],
          projects: [{ id: 2, name: 'bar' }],
        })
      : new Response(null, { status: 204 })
  );

  const { screen } = await renderWithQuery(
    <>
      <AppProjectMenu artifactId='foo' conversationId={1} />
      <Toaster />
    </>
  );

  const menu = screen.getByRole('button', { name: 'Move to project' });

  await menu.click();
  await screen.getByRole('menuitemradio', { name: 'bar' }).click();
  await menu.click();
  await screen.getByRole('menuitem', { name: 'Remove from project' }).click();

  await expect.element(screen.getByText('Removed from project.')).toBeVisible();

  await screen.getByRole('button', { name: 'Undo' }).click();

  const path = '/api/conversations/1/artifacts/foo/pin';

  await expect
    .poll(() => sent(fetch, 'DELETE', 'PUT'))
    .toEqual([
      ['DELETE', path, undefined],
      ['PUT', path, JSON.stringify({ projectId: 2 })],
    ]);
});
