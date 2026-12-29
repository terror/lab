import { Toaster } from '@/components/ui/sonner';
import { connector } from '@/test/connectors';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Connectors } from './connectors';

test('a connecting connector updates on its own', async () => {
  stubFetch(() =>
    Response.json({ connectors: [connector] })
  ).mockResolvedValueOnce(
    Response.json({
      connectors: [{ ...connector, status: 'connecting', tools: [] }],
    })
  );

  const { screen } = await renderWithRouter(Connectors);

  await expect.element(screen.getByText('Connecting…')).toBeVisible();

  await expect
    .element(screen.getByText('2 tools'), { timeout: 4_000 })
    .toBeVisible();
});

test('a half-written connector is still there after closing', async () => {
  stubFetch(() => Response.json({ connectors: [] }));

  const { screen } = await renderWithRouter(Connectors);

  const name = screen.getByLabelText('Name');

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByRole('button', { name: 'Add by URL' }).click();
  await name.fill('foo');
  await userEvent.keyboard('{Escape}');

  await expect.element(name).not.toBeInTheDocument();

  await screen.getByRole('button', { name: 'Add connector' }).click();

  await expect.element(name).toHaveValue('foo');
});

test('a connector added after its dialog closed is not offered again', async () => {
  const created = Promise.withResolvers<Response>();

  stubFetch((_, init) =>
    init?.method === 'POST'
      ? created.promise
      : Response.json({ connectors: [] })
  );

  const { screen } = await renderWithRouter(Connectors);

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByRole('button', { name: 'Add by URL' }).click();
  await screen.getByLabelText('Name').fill('foo');
  await screen.getByLabelText('URL').fill('https://foo.com/mcp');
  await screen.getByRole('button', { name: 'Add' }).click();
  await userEvent.keyboard('{Escape}');

  created.resolve(Response.json({ connectors: [connector] }));

  await expect.element(screen.getByText('2 tools')).toBeVisible();

  await screen.getByRole('button', { name: 'Add connector' }).click();

  await expect.element(screen.getByText('Notion')).toBeVisible();
});

test('a connector sign-in that failed says why, once', async () => {
  stubFetch(() => Response.json({ connectors: [connector] }));

  const { href } = window.location;

  window.history.replaceState(null, '', '?error=expired');

  const { screen } = await renderWithRouter(() => (
    <>
      <Connectors />
      <Toaster />
    </>
  ));

  await expect
    .element(
      screen.getByText(
        'Couldn’t sign in to the connector because the sign-in expired. Try again.'
      )
    )
    .toBeVisible();

  expect(window.location.search).toBe('');

  window.history.replaceState(null, '', href);
});
