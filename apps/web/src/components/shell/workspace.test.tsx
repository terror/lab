import '@/index.css';
import { queryClient } from '@/lib/data/query-client';
import { router } from '@/router';
import { renderWithQuery, stubFetch, swipe } from '@/test/helpers';
import { defaultPreferences } from '@lab/protocol/preferences';
import { RouterProvider } from '@tanstack/react-router';
import type { CSSProperties } from 'react';
import { expect, onTestFinished, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';

async function renderWorkspace(style?: CSSProperties) {
  stubFetch(({ pathname }) => {
    if (pathname === '/api/auth/get-session') {
      return Response.json({
        session: {},
        user: { email: 'foo', id: 'foo', name: 'foo' },
      });
    }

    if (pathname === '/api/conversations/1/view') {
      return new Promise<Response>(() => undefined);
    }

    if (pathname.startsWith('/api/preferences')) {
      return Response.json({ fresh: false, preferences: defaultPreferences });
    }

    return Response.json({
      chats: [],
      conversations: [],
      items: [],
      milestone: null,
      models: [],
      next: null,
      projects: [],
      ready: { images: false, web: false },
      runs: [],
      skills: [],
      tasks: [],
      waiting: [],
    });
  });

  const { screen } = await renderWithQuery(
    <div style={style}>
      <RouterProvider router={router} />
    </div>,
    queryClient
  );

  return screen;
}

test('new chat puts the cursor in the message box, even from home', async () => {
  const screen = await renderWorkspace();

  const start = screen.getByRole('button', { name: 'New chat' }).last();

  for (const _ of [1, 2]) {
    await start.click();

    await expect.element(screen.getByLabelText('Message')).toHaveFocus();
  }
});

test('new chat in the menu closes it and puts the cursor in the message box, even from home', async () => {
  const screen = await renderWorkspace();

  await screen.getByRole('button', { name: 'Open menu' }).click();
  await screen.getByRole('link', { name: 'New chat' }).click();

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();
  await expect.element(screen.getByLabelText('Message')).toHaveFocus();
});

test('search in the menu closes it and puts the cursor in the search box', async () => {
  const screen = await renderWorkspace();

  await screen.getByRole('button', { name: 'Open menu' }).click();
  await screen
    .getByRole('dialog', { name: 'Menu' })
    .getByRole('button', { name: 'Search' })
    .click();

  await expect
    .poll(() => document.querySelector('[data-slot=sheet-content]'))
    .toBeNull();

  await expect.element(screen.getByPlaceholder('Search Lab')).toHaveFocus();
});

test('swiping right opens the menu and swiping left closes it', async () => {
  const screen = await renderWorkspace();

  const main = screen.getByRole('main');

  await expect.element(main).toBeVisible();

  const right = (x: number) =>
    swipe(main.element(), [
      [0, 0, 0],
      [x, 0, 1000],
    ]);

  right(50).finish(2000);

  await expect.element(screen.getByRole('dialog')).not.toBeInTheDocument();

  right(250).finish(2000);

  const menu = screen.getByRole('dialog', { name: 'Menu' });

  await expect.element(menu).toBeVisible();

  swipe(menu.element(), [
    [250, 0, 0],
    [0, 0, 1000],
  ]).finish(2000);

  await expect.element(menu).not.toBeInTheDocument();
});

test('the workspace stays in view behind an open menu', async () => {
  document.body.style.minHeight = '0';

  onTestFinished(() => {
    document.body.style.minHeight = '';
  });

  const screen = await renderWorkspace();

  await expect.element(screen.getByRole('main')).toBeVisible();

  const main = screen.getByRole('main').element();

  await screen.getByRole('button', { name: 'Add to your message' }).click();

  await expect.element(screen.getByRole('menu')).toBeVisible();

  expect(getComputedStyle(document.body).position).toBe('relative');
  expect(main.getBoundingClientRect().bottom).toBe(window.innerHeight);
});

test('the workspace fits the page even when the screen is taller', async () => {
  const screen = await renderWorkspace({ height: 300, position: 'relative' });

  await expect
    .poll(
      () => screen.getByRole('main').element().getBoundingClientRect().bottom
    )
    .toBe(300);
});

test('the phone header names every page but home', async () => {
  const screen = await renderWorkspace();

  const title = () => screen.getByRole('banner').element().textContent;

  await expect.poll(title).toBe('');

  await router.navigate({ to: '/scheduled', viewTransition: false });

  await expect.poll(title).toBe('Scheduled');
});

function width() {
  return document.getElementById('sidebar')?.getBoundingClientRect().width;
}

test('a sidebar left collapsed opens as wide as it was before Lab was reloaded', async () => {
  await page.viewport(1280, 800);

  const before = await renderWorkspace();

  await expect.poll(width).toBe(300);

  before.getByRole('separator').element().focus();

  await userEvent.keyboard('{ArrowRight}');
  await expect.poll(width).toBeGreaterThan(300);

  const chosen = width()!;

  await before.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect.poll(width).toBeCloseTo(56, 0);

  await before.unmount();

  const after = await renderWorkspace();

  await after.getByRole('button', { name: 'Expand sidebar' }).click();

  await expect
    .poll(() => Math.abs((width() ?? 0) - chosen))
    .toBeLessThanOrEqual(1);
});

test('a page stays as it is while the window becomes as narrow as a phone and wide again', async () => {
  await page.viewport(1280, 800);

  const screen = await renderWorkspace();

  await router.navigate({ to: '/', viewTransition: false });

  await expect.poll(width).toBe(300);

  await screen.getByLabelText('Message').fill('foo');

  const message = document.activeElement;

  await page.viewport(414, 800);

  await expect
    .element(screen.getByRole('button', { name: 'Open menu' }))
    .toBeVisible();

  expect(width()).toBeUndefined();
  expect(document.activeElement).toBe(message);

  await page.viewport(1280, 800);

  await expect.poll(width).toBe(300);

  expect(document.activeElement).toBe(message);
});

test('the phone header keeps its title until the next chat is ready', async () => {
  await page.viewport(414, 800);

  const screen = await renderWorkspace();

  await router.navigate({ to: '/scheduled', viewTransition: false });

  const title = () => screen.getByRole('banner').element().textContent;

  await expect.poll(title).toBe('Scheduled');

  void router.navigate({
    params: { id: 1 },
    to: '/c/$id',
    viewTransition: false,
  });

  await expect.poll(() => router.state.location.pathname).toBe('/c/1');

  expect(title()).toBe('Scheduled');
});

test('the menu closes when you go back', async () => {
  const screen = await renderWorkspace();

  await router.navigate({ to: '/projects' });
  await screen.getByRole('button', { name: 'Open menu' }).click();

  const menu = screen.getByRole('dialog', { name: 'Menu' });

  await expect.element(menu).toBeVisible();

  router.history.back();

  await expect.element(menu).not.toBeInTheDocument();
});

test('the menu closes when you go back to the same page with another search', async () => {
  const screen = await renderWorkspace();

  await router.navigate({ search: { filter: 'file' }, to: '/library' });
  await router.navigate({ to: '/library' });
  await screen.getByRole('button', { name: 'Open menu' }).click();

  const menu = screen.getByRole('dialog', { name: 'Menu' });

  await expect.element(menu).toBeVisible();

  router.history.back();

  await expect.element(menu).not.toBeInTheDocument();

  expect(router.state.location.href).toBe('/library?filter=file');
});

test('the menu stays open when the page changes its own search', async () => {
  const screen = await renderWorkspace();

  await router.navigate({ to: '/library' });
  await screen.getByRole('button', { name: 'Open menu' }).click();

  const menu = screen.getByRole('dialog', { name: 'Menu' });

  await expect.element(menu).toBeVisible();

  await router.navigate({
    replace: true,
    search: { q: 'foo' },
    to: '/library',
  });

  await expect.element(menu).toHaveAttribute('data-state', 'open');

  expect(router.state.location.href).toBe('/library?q=foo');
});
