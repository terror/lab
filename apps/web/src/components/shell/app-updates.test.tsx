import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { AppUpdates } from './app-updates';

afterEach(() => {
  delete window.labDesktop;
});

async function openLab(
  check: () => Promise<unknown>,
  install = () => Promise.resolve<unknown>(null)
) {
  const invoke = vi.fn((command: string) =>
    command === 'check_for_update' ? check() : install()
  );

  window.labDesktop = { invoke };

  await renderWithQuery(
    <>
      <AppUpdates />
      <Toaster />
    </>
  );

  return invoke;
}

function checkFromMenu() {
  window.dispatchEvent(
    new CustomEvent('lab:command', { detail: 'check-for-updates' })
  );
}

test('a downloaded update is installed once when you restart', async () => {
  const installed = Promise.withResolvers<null>();

  const invoke = await openLab(
    () => Promise.resolve('1.0.0'),
    () => installed.promise
  );

  await expect
    .element(page.getByText('A new version of the Lab app is available.'))
    .toBeVisible();

  const restart = page.getByRole('button', { name: 'Restart' });

  await restart.click();

  await expect.element(page.getByText('Restarting…')).toBeVisible();
  await expect.element(restart).not.toBeInTheDocument();

  expect(invoke.mock.calls).toEqual([
    ['check_for_update', {}],
    ['install_update', {}],
  ]);

  installed.reject(new Error('foo'));

  await expect.element(restart).toBeVisible();
  await expect
    .element(page.getByText('Couldn’t update the Lab app. Try again.'))
    .toBeVisible();
});

test('the menu says when there is no update', async () => {
  await openLab(() => Promise.resolve(null));

  checkFromMenu();

  await expect.element(page.getByText('Lab is up to date.')).toBeVisible();
});

test('the menu says when the check fails', async () => {
  await openLab(() => Promise.reject(new Error('foo')));

  checkFromMenu();

  await expect
    .element(page.getByText('Couldn’t check for updates. Try again.'))
    .toBeVisible();
});
