import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery } from '@/test/helpers';
import { toast } from 'sonner';
import { afterEach, expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';

import { AppUpdates } from './app-updates';

afterEach(() => {
  delete window.labDesktop;
  toast.dismiss();
});

async function openLab(check: () => Promise<unknown>) {
  const invoke = vi.fn((command: string) =>
    command === 'check_for_update' ? check() : Promise.resolve(null)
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

test('a downloaded update is installed when you restart', async () => {
  const invoke = await openLab(() => Promise.resolve('1.0.0'));

  await expect
    .element(page.getByText('A new version of the Lab app is available.'))
    .toBeVisible();

  await page.getByRole('button', { name: 'Restart' }).click();

  expect(invoke.mock.calls).toEqual([['check_for_update'], ['install_update']]);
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
