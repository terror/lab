import '@/index.css';
import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';

import { Settings } from './settings';

async function sections(admin: boolean) {
  stubFetch(({ pathname }) =>
    Response.json(pathname === '/api/profile' ? { admin } : {})
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  const nav = screen.getByRole('navigation', { name: 'Settings' });

  await expect.element(nav.getByRole('link', { name: 'Usage' })).toBeVisible();

  await expect
    .poll(() => nav.getByRole('link', { name: 'Providers' }).query() !== null)
    .toBe(admin);

  await screen.unmount();
}

test('only the admin sees provider settings', async () => {
  await sections(true);
  await sections(false);
});

test('a settings section can be linked to directly', async () => {
  await page.viewport(414, 896);

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/profile'
        ? { admin: false }
        : { instructions: '', memories: [], merges: [], referenceChats: false }
    )
  );

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/?section=memory'] }),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Memory' }))
    .toBeVisible();

  await expect
    .element(screen.getByRole('link', { name: 'Settings' }))
    .toHaveAttribute('href', '/settings');

  await expect
    .element(screen.getByRole('link', { name: 'Back to chat' }))
    .toHaveAttribute('href', '/');
});

test('Workspace comes last, and old links to People open it', async () => {
  await page.viewport(1280, 800);

  stubFetch(() =>
    Response.json({
      admin: true,
      default: null,
      invites: [],
      removed: [],
      models: [],
      people: [],
    })
  );

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/?section=people'] }),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  const last = screen
    .getByRole('navigation', { name: 'Settings' })
    .getByRole('link')
    .last();

  await expect.element(last).toHaveTextContent('Workspace');
  await expect.element(last).toHaveAttribute('aria-current', 'page');
});

test('back to chat returns to where settings was opened from', async () => {
  stubFetch(() => Response.json({ admin: false }));

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  router.history.push('/?section=appearance');

  await screen.getByRole('link', { name: 'Back to chat' }).click();

  await expect
    .poll(() => [router.state.location.href, router.history.canGoBack()])
    .toEqual(['/', false]);
});

test('on a narrow screen the section list opens a section', async () => {
  await page.viewport(414, 896);

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/profile'
        ? { admin: false }
        : { instructions: '', memories: [], merges: [], referenceChats: false }
    )
  );

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await screen.getByRole('link', { name: 'Memory' }).click();

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Memory' }))
    .toBeVisible();
});

test('back from a section opened in the list returns to the list, and back to chat skips it', async () => {
  await page.viewport(414, 896);

  stubFetch(() => Response.json({ admin: false }));

  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/library'] }),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  const open = async () => {
    await screen.getByRole('link', { name: 'Appearance' }).click();

    await expect
      .poll(() => router.state.location.href)
      .toBe('/settings?section=appearance');
  };

  router.history.push('/settings');

  await open();

  router.history.back();

  await expect.poll(() => router.state.location.href).toBe('/settings');

  await open();

  await screen.getByRole('link', { name: 'Settings' }).click();

  await expect.poll(() => router.state.location.href).toBe('/settings');

  await open();

  await screen.getByRole('link', { name: 'Back to chat' }).click();

  await expect.poll(() => router.state.location.href).toBe('/library');
});

test('on a wide screen Settings opens on Appearance beside the nav', async () => {
  await page.viewport(1280, 800);

  stubFetch(() => Response.json({ admin: false }));

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await expect
    .element(
      screen
        .getByRole('navigation', { name: 'Settings' })
        .getByRole('link', { name: 'Appearance' })
    )
    .toHaveAttribute('aria-current', 'page');
  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Appearance' }))
    .toBeVisible();
});

test('a section opens at its top after another was scrolled', async () => {
  await page.viewport(1280, 300);

  stubFetch(() => Response.json({ admin: false }));

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Appearance' }))
    .toBeVisible();

  const scroller = screen.container.querySelector('.overflow-y-auto');

  scroller?.scrollTo(0, 100);

  const before = scroller?.scrollTop;

  router.history.push('/?section=shortcuts');

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Shortcuts' }))
    .toBeVisible();

  expect([before, scroller?.scrollTop]).toEqual([100, 0]);
});

test('the line numbers setting saves to the account', async () => {
  await page.viewport(1280, 800);

  const fetch = stubFetch(() => Response.json({ admin: false }));

  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({ component: Settings }),
  });

  const { screen } = await renderWithQuery(<RouterProvider router={router} />);

  await screen
    .getByRole('switch', { name: 'Line numbers in code blocks' })
    .click();

  await expect
    .poll(() =>
      fetch.mock.calls
        .filter(([, init]) => init?.method === 'PATCH')
        .map(([input, init]) => [requestUrl(input).pathname, init?.body])
    )
    .toEqual([['/api/preferences', JSON.stringify({ lineNumbers: true })]]);
});
