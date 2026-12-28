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

  await expect
    .element(screen.getByRole('button', { name: 'Cloud' }))
    .not.toBeInTheDocument();
});

test('the desktop app switches between the cloud and this Mac', async () => {
  const { folder, id, name } = mac;

  window.labDesktop = {
    invoke: vi.fn((command: string) =>
      Promise.resolve({
        folder: command === 'computer_choose' ? folder : null,
        id,
        name,
      })
    ),
  };

  const state = { status: cloud as object };

  const fetch = stubFetch((_url, init) => {
    if (init?.method === 'PATCH') {
      const change = parsed(init.body) as {
        mac: object | null;
      };

      state.status = {
        ...cloud,
        mac: change.mac && { ...change.mac, connected: true },
      };
    }

    return Response.json(state.status);
  });

  const { screen } = await renderWithRouter(Computer);

  await screen.getByRole('button', { name: 'This Mac' }).click();

  await expect.element(screen.getByText('~/bar')).toBeVisible();
  await expect.element(screen.getByText('Connected')).toBeVisible();

  await screen.getByRole('switch').click();

  await expect
    .element(
      screen.getByText('Lab runs commands and changes files on its own.')
    )
    .toBeVisible();

  await screen.getByRole('button', { name: 'Cloud' }).click();

  await expect.element(screen.getByText('~/bar')).not.toBeInTheDocument();

  expect(sent(fetch, 'PATCH').map(([, , body]) => parsed(body))).toEqual([
    { mac },
    { mac: { ...mac, ask: false } },
    { mac: null },
  ]);
});

test('elsewhere the page names the Mac Lab works on', async () => {
  stubFetch(() =>
    Response.json({ ...cloud, mac: { ...mac, connected: false } })
  );

  const { screen } = await renderWithRouter(Computer);

  await expect
    .element(screen.getByRole('button', { name: 'Qux' }))
    .toHaveAttribute('aria-pressed', 'true');

  await expect
    .element(screen.getByText('Open the Lab app on Qux.'))
    .toBeVisible();

  await expect
    .element(screen.getByRole('button', { name: 'Change' }))
    .not.toBeInTheDocument();
});
