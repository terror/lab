import { FakeEventSource, fetchedPaths, stubFetch } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

test('starting up asks for the account and lists at once and only once', async () => {
  await page.viewport(1280, 800);

  vi.stubGlobal('EventSource', FakeEventSource);

  vi.spyOn(navigator.serviceWorker, 'register').mockReturnValue(
    new Promise(() => undefined)
  );

  const models = Promise.withResolvers<Response>();

  const fetch = stubFetch(({ pathname }) => {
    if (pathname === '/api/auth/get-session') {
      return Response.json({
        session: {},
        user: { email: 'foo', id: 'foo', name: 'foo' },
      });
    }

    return pathname === '/api/models'
      ? models.promise
      : Response.json({
          chats: [],
          conversations: [],
          next: null,
          preferences: defaultPreferences,
          projects: [],
        });
  });

  const started = [
    '/api/auth/get-session',
    '/api/conversations?filter=pinned&sort=activity',
    '/api/conversations?filter=recent&sort=activity',
    '/api/projects',
  ];

  const asked = () =>
    fetchedPaths(fetch)
      .filter((path) => started.includes(path))
      .toSorted();

  const root = document.createElement('div');

  root.id = 'root';
  document.body.append(root);

  window.history.replaceState(null, '', '/');

  await import('./main');

  await expect.poll(asked).toEqual(started);

  models.resolve(Response.json({ default: null, models: [] }));

  await expect
    .element(page.getByRole('link', { name: 'Scheduled' }))
    .toBeVisible();

  expect(asked()).toEqual(started);
});
