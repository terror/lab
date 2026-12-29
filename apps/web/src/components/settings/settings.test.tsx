import '@/index.css';
import { openSettings } from '@/lib/data/settings';
import {
  emulateTouch,
  renderWithRouter,
  sent,
  stubFetch,
  swipe,
} from '@/test/helpers';
import { QueryClient } from '@tanstack/react-query';
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { Settings } from './settings';

vi.mock('@/lib/data/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/auth')>()),
  useUser: () => ({ email: 'foo@bar.com', id: 'foo', name: 'foo' }),
}));

async function sections(admin: boolean) {
  stubFetch(({ pathname }) =>
    Response.json(pathname === '/api/profile' ? { admin } : {})
  );

  const { screen } = await renderWithRouter(Settings);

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

  const { screen } = await renderWithRouter(Settings, {
    path: '/?section=memory',
  });

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Memory' }))
    .toBeVisible();

  await expect
    .element(screen.getByRole('link', { name: 'Settings' }))
    .toHaveAttribute('href', '/settings');

  await expect
    .element(screen.getByRole('link', { name: 'Back to chat' }))
    .not.toBeInTheDocument();
});

test('settings go from you, to Lab, to upkeep, to the workspace', async () => {
  await page.viewport(1280, 800);

  stubFetch(() => Response.json({ admin: true }));

  const { screen } = await renderWithRouter(Settings, {
    path: '/?section=appearance',
  });

  const nav = screen.getByRole('navigation', { name: 'Settings' });

  await expect
    .poll(() =>
      [...nav.element().children].map((group) =>
        [...group.children].map((link) => link.textContent)
      )
    )
    .toEqual([
      ['Profile', 'Appearance', 'Notifications', 'Shortcuts'],
      ['Memory', 'Skills', 'Connectors', 'Computer'],
      ['Usage', 'Trash'],
      ['Workspace', 'Providers'],
      ['Labs'],
    ]);
});

test('a phone has no shortcuts to set', async () => {
  await page.viewport(414, 896);
  await emulateTouch();

  stubFetch(() => Response.json({ admin: false }));

  const { screen } = await renderWithRouter(Settings);

  const nav = screen.getByRole('navigation', { name: 'Settings' });

  await expect
    .poll(() =>
      [...(nav.query()?.querySelectorAll('ul:first-child a') ?? [])].map(
        ({ textContent }) => textContent
      )
    )
    .toEqual(['Profile', 'Appearance', 'Notifications']);
});

test('back to chat returns to where settings was opened from', async () => {
  await page.viewport(1280, 800);

  stubFetch(() => Response.json({ admin: false }));

  const { router, screen } = await renderWithRouter(Settings);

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

  const { screen } = await renderWithRouter(Settings);

  await screen.getByRole('link', { name: 'Memory' }).click();

  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Memory' }))
    .toBeVisible();
});

test('back from a section opened in the list returns to the list, and back to chat skips it', async () => {
  await page.viewport(414, 896);

  stubFetch(() => Response.json({ admin: false }));

  const { router, screen } = await renderWithRouter(Settings, {
    path: '/library',
  });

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

  await page.viewport(1280, 800);

  await screen.getByRole('link', { name: 'Back to chat' }).click();

  await expect.poll(() => router.state.location.href).toBe('/library');
});

test('swiping right in the home-screen app goes back to the list', async ({
  onTestFinished,
}) => {
  await page.viewport(414, 896);
  await emulateTouch();

  navigator.standalone = true;

  onTestFinished(() => {
    delete navigator.standalone;
  });

  stubFetch(() => Response.json({ admin: false }));

  const { router, screen } = await renderWithRouter(Settings, {
    path: '/settings?section=appearance',
  });

  const heading = screen.getByRole('heading', { level: 1, name: 'Appearance' });

  await expect.element(heading).toBeVisible();

  const { finish } = swipe(heading.element(), [
    [0, 100, 0],
    [300, 100, 500],
  ]);

  await expect
    .poll(() => screen.container.querySelector('[inert] nav') !== null)
    .toBe(true);

  finish(1000);

  await expect
    .poll(() => [
      router.state.location.href,
      screen.container.querySelector('[inert] nav'),
    ])
    .toEqual(['/settings', null]);
});

test('on a wide screen Settings opens on Profile beside the nav', async () => {
  await page.viewport(1280, 800);

  stubFetch(() => Response.json({ admin: false }));

  const { screen } = await renderWithRouter(Settings);

  await expect
    .element(
      screen
        .getByRole('navigation', { name: 'Settings' })
        .getByRole('link', { name: 'Profile' })
    )
    .toHaveAttribute('aria-current', 'page');
  await expect
    .element(screen.getByRole('heading', { level: 1, name: 'Profile' }))
    .toBeVisible();
});

test('a section opens at its top after another was scrolled', async () => {
  await page.viewport(1280, 300);

  stubFetch(() => Response.json({ admin: false }));

  const { router, screen } = await renderWithRouter(Settings, {
    path: '/?section=appearance',
  });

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

test('opening settings loads who is an admin first', async () => {
  stubFetch(({ pathname }) =>
    Response.json(pathname === '/api/profile' ? { admin: true } : {})
  );

  const client = new QueryClient();

  await openSettings(client, 'workspace');

  expect(client.getQueryData(['profile'])).toEqual({ admin: true });
});

test('opening usage loads the past year first', async () => {
  stubFetch(() => Response.json({}));

  const client = new QueryClient();

  await openSettings(client, 'usage');

  expect(client.getQueryData(['usage', 365])).toEqual({});
});

test('the line numbers setting saves to the account', async () => {
  await page.viewport(1280, 800);

  const fetch = stubFetch(() => Response.json({ admin: false }));

  const { screen } = await renderWithRouter(Settings, {
    path: '/?section=appearance',
  });

  await screen
    .getByRole('switch', { name: 'Line numbers in code blocks' })
    .click();

  await expect
    .poll(() => sent(fetch, 'PATCH'))
    .toEqual([
      ['PATCH', '/api/preferences', JSON.stringify({ lineNumbers: true })],
    ]);
});
