import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { openPagesOnPhone, sharesDownloads } from './native';

afterEach(() => {
  delete window.ReactNativeWebView;
});

test('the phone app opens other pages itself', async () => {
  const postMessage = vi.fn();

  window.ReactNativeWebView = { postMessage };

  const rootRoute = createRootRoute({ component: Outlet });

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: rootRoute.addChildren(
      ['/', '/c/$id', '/library', '/settings'].map((path) =>
        createRoute({ getParentRoute: () => rootRoute, path })
      )
    ),
  });

  openPagesOnPhone(router);

  await render(<RouterProvider router={router} />);

  const visited = new Array<string>();

  for (const href of [
    '/c/1',
    '/c/1?agent=2',
    '/library',
    '/settings?section=memory',
    '/c/3',
  ]) {
    await router.navigate({ href });

    visited.push(router.state.location.href);
  }

  expect({
    opened: postMessage.mock.calls.map(([message]) => JSON.parse(message)),
    visited,
  }).toEqual({
    opened: [
      { path: '/library', type: 'open' },
      { path: '/settings?section=memory', type: 'open' },
      { path: '/c/3', type: 'open' },
    ],
    visited: [
      '/c/1',
      '/c/1?agent=2',
      '/c/1?agent=2',
      '/c/1?agent=2',
      '/c/1?agent=2',
    ],
  });
});

test.for([
  [{ maxTouchPoints: 5, standalone: true }, true] as const,
  [{ maxTouchPoints: 0, standalone: true }, false] as const,
  [{ maxTouchPoints: 5 }, false] as const,
])('downloads from %o are shared: %s', ([navigator, expected]) => {
  vi.stubGlobal('navigator', navigator);

  expect(sharesDownloads()).toBe(expected);
});
