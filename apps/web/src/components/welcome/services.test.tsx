import { openSignIn } from '@/lib/data/connectors';
import { connector } from '@/test/connectors';
import { renderWithRouter, sent, stubFetch } from '@/test/helpers';
import { connectorServices } from '@lab/protocol/connectors';
import { expect, test, vi } from 'vitest';

import { Services } from './services';

vi.mock('@/lib/data/connectors', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/connectors')>()),
  openSignIn: vi.fn(),
}));

const { gmail, todoist } = connectorServices;

test('services connect in place, and only those the server can connect show', async () => {
  const added = {
    ...connector,
    id: 2,
    state: { kind: 'unauthorized' },
    url: todoist.url,
  };

  const connected = { ...connector, url: gmail.url };

  const fetch = stubFetch(({ pathname }, init) => {
    if (pathname === '/api/connectors/services') {
      return Response.json({ services: [{ url: gmail.url }] });
    }

    return Response.json({
      connectors: init?.method === 'POST' ? [connected, added] : [connected],
    });
  });

  const { screen } = await renderWithRouter(Services);

  await screen.getByRole('button', { name: 'Show more' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Connect Airtable' }))
    .toHaveFocus();

  const shown = screen
    .getByRole('button')
    .elements()
    .map((button) => button.getAttribute('aria-label'));

  expect([shown, screen.getByText('Connected').elements().length]).toEqual([
    ['Connect Todoist', 'Connect Notion', 'Connect Linear', 'Connect Airtable'],
    1,
  ]);

  await screen.getByRole('button', { name: 'Connect Todoist' }).click();

  await expect.element(screen.getByText('Connecting…')).toBeVisible();

  expect(sent(fetch, 'POST')).toEqual([
    [
      'POST',
      '/api/connectors',
      JSON.stringify({ name: 'Todoist', url: todoist.url }),
    ],
  ]);
  expect(vi.mocked(openSignIn).mock.calls).toEqual([[2, 'welcome']]);
});

test('a service whose API key does not work opens in settings', async () => {
  stubFetch(() =>
    Response.json({
      connectors: [
        {
          ...connector,
          hasKey: true,
          state: { kind: 'unauthorized' },
          url: todoist.url,
        },
      ],
      services: [],
    })
  );

  const { router, screen } = await renderWithRouter(Services);

  await screen.getByRole('button', { name: 'Connect Todoist' }).click();

  await expect
    .poll(() => router.state.location.href)
    .toBe('/settings?connector=1&section=connectors');

  expect(openSignIn).not.toHaveBeenCalled();
});
