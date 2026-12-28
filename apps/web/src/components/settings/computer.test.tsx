import { renderWithRouter, sent, stubFetch } from '@/test/helpers';
import { afterEach, expect, test, vi } from 'vitest';

import { Computer } from './computer';

afterEach(() => {
  delete window.labDesktop;
});

function parsed(body: unknown): unknown {
  return typeof body === 'string' ? JSON.parse(body) : undefined;
}

const cloud = { computer: null, mac: null, network: 'full', provider: null };

const mac = { ask: true, folder: '/Users/foo/bar', id: 'baz', name: 'Qux' };

test('without a computer the admin is sent to Providers', async () => {
  stubFetch(({ pathname }) =>
    Response.json(pathname === '/api/profile' ? { admin: true } : cloud)
  );

  const { screen } = await renderWithRouter(Computer);

  await expect
    .element(screen.getByRole('link', { name: 'Open Providers' }))
    .toHaveAttribute('href', '/settings?section=providers');

  await expect.element(screen.getByText('Your Mac')).not.toBeInTheDocument();
});

test('the desktop app adds this Mac beside the cloud computer', async () => {
  const { folder, id, name } = mac;

  window.labDesktop = {
    invoke: vi.fn((command: string) =>
      Promise.resolve({
        ask: command !== 'computer_ask',
        folder: command === 'computer_device' ? null : folder,
        id,
        name,
      })
    ),
  };

  const state = { status: { ...cloud, provider: 'Foo' } as object };

  const fetch = stubFetch((_url, init) => {
    if (init?.method === 'PATCH') {
      const change = parsed(init.body) as { mac: object | null };

      state.status = {
        ...state.status,
        mac: change.mac && { ...change.mac, connected: true },
      };
    }

    return Response.json(state.status);
  });

  const { screen } = await renderWithRouter(Computer);

  await screen.getByRole('switch', { exact: false, name: 'This Mac' }).click();

  await expect.element(screen.getByText('~/bar')).toBeVisible();
  await expect.element(screen.getByText('Connected')).toBeVisible();
  await expect.element(screen.getByText('Not created yet')).toBeVisible();

  await screen
    .getByRole('switch', { exact: false, name: 'Ask before changes' })
    .click();

  await expect
    .element(
      screen.getByText('Lab runs commands and changes files on its own.')
    )
    .toBeVisible();

  await screen.getByRole('switch', { exact: false, name: 'This Mac' }).click();

  await expect.element(screen.getByText('~/bar')).not.toBeInTheDocument();

  expect(sent(fetch, 'PATCH').map(([, , body]) => parsed(body))).toEqual([
    { mac },
    { mac: null },
  ]);
});

test('elsewhere the page shows the Mac Lab can use', async () => {
  stubFetch(() =>
    Response.json({ ...cloud, mac: { ...mac, connected: false } })
  );

  const { screen } = await renderWithRouter(Computer);

  await expect
    .element(screen.getByRole('switch', { exact: false, name: 'Qux' }))
    .toBeChecked();

  await expect
    .element(
      screen.getByRole('switch', { exact: false, name: 'Ask before changes' })
    )
    .toBeDisabled();

  await expect
    .element(screen.getByText('Open the Lab app on Qux.'))
    .toBeVisible();

  await expect
    .element(screen.getByRole('button', { name: 'Change' }))
    .not.toBeInTheDocument();
});
