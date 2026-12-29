import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { SendFromIphone } from './send-from-iphone';

const key = { createdAt: new Date(2020, 0, 2).toISOString(), usedAt: null };

test('a key is shown once after it is created or replaced', async () => {
  let secret = 'foo';

  const fetch = stubFetch((_, init) =>
    init?.method === 'POST'
      ? Response.json({ key, secret }, { status: 201 })
      : Response.json({ key: null })
  );

  const { client, screen } = await renderWithQuery(<SendFromIphone />);

  await screen.getByRole('button', { name: 'Create key' }).click();

  await expect.element(screen.getByText('Bearer foo')).toBeVisible();
  await expect
    .element(screen.getByText(`${window.location.origin}/api/send`))
    .toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'Copy key' }))
    .toBeVisible();

  secret = 'bar';

  await screen.getByRole('button', { name: 'Replace' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Replace' })
    .click();

  await expect.element(screen.getByText('Bearer bar')).toBeVisible();
  expect(screen.getByText('Bearer foo').query()).toBeNull();
  expect(client.getQueryData(['send-key'])).toEqual({ key });
  expect(sent(fetch, 'POST')).toEqual([
    ['POST', '/api/send/key', undefined],
    ['POST', '/api/send/key', undefined],
  ]);
});

test('a key can be removed after asking', async () => {
  const usedAt = new Date(2020, 1, 3).toISOString();

  const fetch = stubFetch((_, init) =>
    Response.json({
      key: init?.method === 'DELETE' ? null : { ...key, usedAt },
    })
  );

  const { screen } = await renderWithQuery(
    <>
      <SendFromIphone />
      <Toaster />
    </>
  );

  await expect.element(screen.getByText('Last used Feb 3, 2020')).toBeVisible();
  expect(screen.getByText(/^Bearer/).query()).toBeNull();

  await screen.getByRole('button', { name: 'Remove' }).click();

  expect(sent(fetch, 'DELETE')).toEqual([]);

  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove' })
    .click();

  await expect.element(screen.getByText('Key removed.')).toBeVisible();
  await expect
    .element(screen.getByRole('button', { name: 'Create key' }))
    .toBeVisible();
  expect(sent(fetch, 'DELETE')).toEqual([
    ['DELETE', '/api/send/key', undefined],
  ]);
});
