import { openSignIn } from '@/lib/data/connectors';
import { connector } from '@/test/connectors';
import { renderWithRouter, sent, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Connectors } from './connectors';

vi.mock('@/lib/data/connectors', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/connectors')>()),
  openSignIn: vi.fn(),
}));

test('a connector is added by its URL and counts its tools', async () => {
  const fetch = stubFetch((_, init) =>
    Response.json({
      connectors: init?.method === 'POST' ? [connector] : [],
    })
  );

  const { screen } = await renderWithRouter(Connectors);

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByRole('button', { name: 'Add by URL' }).click();
  await screen.getByLabelText('Name').fill('foo');
  await screen.getByLabelText('URL').fill('https://foo.com/mcp');
  await screen.getByRole('button', { name: 'Add' }).click();

  await expect.element(screen.getByText('2 tools')).toBeVisible();

  const [, init] = fetch.mock.calls.at(-1) ?? [];

  expect(typeof init?.body === 'string' && JSON.parse(init.body)).toEqual({
    name: 'foo',
    url: 'https://foo.com/mcp',
  });
});

test('picking a service adds it and goes straight to its sign-in, once', async () => {
  const url = 'https://mcp.notion.com/mcp';

  const added = { ...connector, status: 'unauthorized', tools: [], url };

  const fetch = stubFetch((_, init) =>
    Response.json({ connectors: init?.method === 'POST' ? [added] : [] })
  );

  const { screen } = await renderWithRouter(Connectors);

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByText('Notion').click();

  await expect.poll(() => vi.mocked(openSignIn).mock.calls).toEqual([[1]]);

  const [, init] = fetch.mock.calls.at(-1) ?? [];

  expect(typeof init?.body === 'string' && JSON.parse(init.body)).toEqual({
    name: 'Notion',
    url,
  });

  await screen.getByRole('button', { name: 'Add connector' }).click();

  const again = screen.getByRole('button', { name: 'NotionAdded' });

  await expect.element(screen.getByText('Todoist')).toBeVisible();
  await expect.element(again).not.toBeInTheDocument();

  await screen.getByRole('button', { name: 'Show more' }).click();

  await expect.element(again).toBeDisabled();
});

test('searching finds services that are not shown yet', async () => {
  stubFetch(() => Response.json({ connectors: [] }));

  const { screen } = await renderWithRouter(Connectors);

  await screen.getByRole('button', { name: 'Add connector' }).click();

  const search = screen.getByLabelText('Search services');

  await search.fill('DNS');

  await expect.element(screen.getByText('Cloudflare')).toBeVisible();

  await search.fill('foo');

  await expect.element(screen.getByText('No matches')).toBeVisible();
});

test('a service that uses an API key opens the form filled in', async () => {
  const fetch = stubFetch(() => Response.json({ connectors: [] }));

  const { screen } = await renderWithRouter(Connectors);

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByLabelText('Search services').fill('render');
  await screen.getByText('Deploys and logs').click();

  const add = screen.getByRole('button', { name: 'Add' });

  await expect.element(add).toBeDisabled();

  const key = screen.getByLabelText('API key');

  await expect.element(key).toHaveFocus();

  await key.fill(' foo ');
  await add.click();

  await expect
    .poll(() => sent(fetch, 'POST'))
    .toEqual([
      [
        'POST',
        '/api/connectors',
        '{"apiKey":"foo","name":"Render","url":"https://mcp.render.com/mcp"}',
      ],
    ]);
});

test('going back from a service that uses an API key clears the form', async () => {
  stubFetch(() => Response.json({ connectors: [] }));

  const { screen } = await renderWithRouter(Connectors);

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByLabelText('Search services').fill('render');
  await screen.getByText('Deploys and logs').click();
  await screen.getByRole('button', { name: 'Back' }).click();
  await screen.getByRole('button', { name: 'Add by URL' }).click();

  await expect.element(screen.getByLabelText('Name')).toHaveValue('');
});

test('a service that uses an API key keeps its form when its URL changes', async () => {
  stubFetch(() => Response.json({ connectors: [] }));

  const { screen } = await renderWithRouter(Connectors);

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByLabelText('Search services').fill('render');
  await screen.getByText('Deploys and logs').click();
  await screen.getByLabelText('URL').fill('https://foo.com/mcp');
  await userEvent.keyboard('{Escape}');
  await screen.getByRole('button', { name: 'Add connector' }).click();

  await expect
    .element(screen.getByRole('heading', { name: 'Add Render' }))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Back' }).click();
  await screen.getByRole('button', { name: 'Add by URL' }).click();

  await expect.element(screen.getByLabelText('Name')).toHaveValue('');
});

test('services the server has a client for are offered', async () => {
  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/connectors/services'
        ? { services: [{ about: 'bar', name: 'Foo', url: 'https://foo.com' }] }
        : { connectors: [] }
    )
  );

  const { screen } = await renderWithRouter(Connectors);

  await screen.getByRole('button', { name: 'Add connector' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Foobar' }))
    .toBeEnabled();
});
