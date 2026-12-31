import { NewChat } from '@/components/home/new-chat';
import { preferencesQueryOptions } from '@/lib/data/preferences';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { type Shortcuts, defaultPreferences } from '@lab/protocol/preferences';
import { QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import { SearchProvider } from './search-provider';

afterEach(() => {
  delete window.labDesktop;
});

async function openLab(shortcuts: Shortcuts = {}, children?: ReactNode) {
  stubFetch(() =>
    Response.json({
      conversations: [],
      models: [],
      pins: [],
      preferences: defaultPreferences,
      projects: [],
    })
  );

  const client = new QueryClient();

  client.setQueryData(preferencesQueryOptions.queryKey, {
    ...defaultPreferences,
    shortcuts,
  });

  const { router } = await renderWithRouter(
    () => <SearchProvider>{children}</SearchProvider>,
    { client, path: '/foo' }
  );

  return router;
}

test('keyboard shortcuts open settings and a new chat', async () => {
  const router = await openLab();

  await userEvent.keyboard('{Control>},{/Control}');

  await expect.poll(() => router.state.location.pathname).toBe('/settings');

  router.history.push('/settings?foo=bar');

  await userEvent.keyboard('{Control>},{/Control}');

  await expect
    .poll(() => [router.state.location.href, router.history.length])
    .toEqual(['/settings', 3]);

  await userEvent.keyboard('{Control>}{Shift>}O{/Shift}{/Control}');

  await expect.poll(() => router.state.location.pathname).toBe('/');
});

test('command-n starts a new chat only in the desktop app', async () => {
  const router = await openLab();

  await userEvent.keyboard('{Meta>}n{/Meta}');

  expect(router.state.location.pathname).toBe('/foo');

  window.labDesktop = { invoke: vi.fn() };

  await userEvent.keyboard('{Meta>}n{/Meta}');

  await expect.poll(() => router.state.location.pathname).toBe('/');
});

test('a new chat puts the cursor in the message box', async () => {
  await openLab({}, <NewChat user={{ id: 'foo' }} />);

  const message = page.getByLabelText('Message');

  await userEvent.keyboard('{Control>}{Shift>}O{/Shift}{/Control}');

  await expect.element(message).toHaveFocus();

  await userEvent.keyboard('{Control>}k{/Control}');

  await expect.element(page.getByRole('dialog')).toBeVisible();

  await userEvent.keyboard('{Control>}{Shift>}O{/Shift}{/Control}');

  await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

  await expect.element(message).toHaveFocus();
});

test('a changed shortcut replaces the default', async () => {
  const router = await openLab({ 'new-chat': 'CmdOrCtrl+KeyJ' });

  await userEvent.keyboard('{Control>}{Shift>}O{/Shift}{/Control}');

  expect(router.state.location.pathname).toBe('/foo');

  await userEvent.keyboard('{Control>}j{/Control}');

  await expect.poll(() => router.state.location.pathname).toBe('/');
});

function run(detail: string) {
  window.dispatchEvent(new CustomEvent('lab:command', { detail }));
}

test('the desktop menu runs the same commands as the shortcuts', async () => {
  const router = await openLab();

  run('settings');

  await expect.poll(() => router.state.location.pathname).toBe('/settings');

  run('new-chat');

  await expect.poll(() => router.state.location.pathname).toBe('/');
});

test('a new project closes when a new chat starts, also from home, and when you go back', async () => {
  const router = await openLab();

  const dialog = page.getByRole('dialog', { name: 'New project' });

  const create = async () => {
    await userEvent.keyboard('{Control>}k{/Control}');
    await page.getByRole('combobox', { name: 'Search Lab' }).fill('new pro');
    await page.getByRole('option', { name: /^New project/ }).click();
    await expect.element(dialog).toBeVisible();
  };

  for (const _ of [1, 2]) {
    await create();
    await userEvent.keyboard('{Control>}{Shift>}O{/Shift}{/Control}');
    await expect.element(dialog).not.toBeInTheDocument();
  }

  expect(router.state.location.pathname).toBe('/');

  await create();
  router.history.back();

  await expect.element(dialog).not.toBeInTheDocument();

  expect(router.state.location.pathname).toBe('/foo');
});
