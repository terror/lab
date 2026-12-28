import { Toaster } from '@/components/ui/sonner';
import { openSignIn } from '@/lib/data/connectors';
import { renderWithQuery, sent, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Connectors } from './connectors';

vi.mock('@/lib/data/connectors', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/connectors')>()),
  openSignIn: vi.fn(),
}));

const connector = {
  enabled: true,
  error: null,
  id: 1,
  name: 'foo',
  status: 'connected',
  tools: [
    { description: 'baz', name: 'bar', readOnly: true },
    { description: 'qux', name: 'quux', readOnly: false },
  ],
  trustReadOnly: false,
  url: 'https://foo.com/mcp',
};

test('a connector is added by its URL and lists its tools', async () => {
  const fetch = stubFetch((_, init) =>
    Response.json({
      connectors: init?.method === 'POST' ? [connector] : [],
    })
  );

  const { screen } = await renderWithQuery(<Connectors />);

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByRole('button', { name: 'Add by URL' }).click();
  await screen.getByLabelText('Name').fill('foo');
  await screen.getByLabelText('URL').fill('https://foo.com/mcp');
  await screen.getByRole('button', { name: 'Add' }).click();

  await screen.getByText('2 tools').click();

  await expect.element(screen.getByText('quux')).toBeVisible();

  const [, init] = fetch.mock.calls.at(-1) ?? [];

  expect(typeof init?.body === 'string' && JSON.parse(init.body)).toEqual({
    name: 'foo',
    url: 'https://foo.com/mcp',
  });
});

test('a connecting connector updates on its own', async () => {
  stubFetch(() =>
    Response.json({ connectors: [connector] })
  ).mockResolvedValueOnce(
    Response.json({
      connectors: [{ ...connector, status: 'connecting', tools: [] }],
    })
  );

  const { screen } = await renderWithQuery(<Connectors />);

  await expect.element(screen.getByText('Connecting…')).toBeVisible();

  await expect
    .element(screen.getByText('2 tools'), { timeout: 4_000 })
    .toBeVisible();
});

test('a half-written connector is still there after closing', async () => {
  stubFetch(() => Response.json({ connectors: [] }));

  const { screen } = await renderWithQuery(<Connectors />);

  const name = screen.getByLabelText('Name');

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByRole('button', { name: 'Add by URL' }).click();
  await name.fill('foo');
  await userEvent.keyboard('{Escape}');

  await expect.element(name).not.toBeInTheDocument();

  await screen.getByRole('button', { name: 'Add connector' }).click();

  await expect.element(name).toHaveValue('foo');
});

test('picking a service adds it and goes straight to its sign-in, once', async () => {
  const url = 'https://mcp.notion.com/mcp';

  const added = { ...connector, status: 'unauthorized', tools: [], url };

  const fetch = stubFetch((_, init) =>
    Response.json({ connectors: init?.method === 'POST' ? [added] : [] })
  );

  const { screen } = await renderWithQuery(<Connectors />);

  await screen.getByRole('button', { name: 'Add connector' }).click();
  await screen.getByText('Notion').click();

  await expect.poll(() => vi.mocked(openSignIn).mock.calls).toEqual([[1]]);

  const [, init] = fetch.mock.calls.at(-1) ?? [];

  expect(typeof init?.body === 'string' && JSON.parse(init.body)).toEqual({
    name: 'Notion',
    url,
  });

  await screen.getByRole('button', { name: 'Add connector' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'NotionAdded' }))
    .toBeDisabled();
});

test('a connector that cannot connect says why and can reconnect', async () => {
  const fetch = stubFetch(() =>
    Response.json({
      connectors: [{ ...connector, error: 'bar', status: 'error', tools: [] }],
    })
  );

  const { screen } = await renderWithQuery(<Connectors />);

  await expect.element(screen.getByText('bar')).toBeVisible();

  await screen.getByRole('button', { name: 'Reconnect' }).click();

  await expect
    .poll(() => sentPaths(fetch, 'POST'))
    .toEqual(['/api/connectors/1/reconnect']);
});

test('a connector that needs sign-in links to signing in', async () => {
  stubFetch(() =>
    Response.json({
      connectors: [{ ...connector, status: 'unauthorized', tools: [] }],
    })
  );

  const { screen } = await renderWithQuery(<Connectors />);

  await expect
    .element(screen.getByRole('link', { name: 'Sign in' }))
    .toHaveAttribute('href', '/api/connectors/1/authorize');
});

test('deleting a connector asks first', async () => {
  const fetch = stubFetch(() => Response.json({ connectors: [connector] }));

  const { screen } = await renderWithQuery(<Connectors />);

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete' })
    .click();

  await expect
    .poll(() => sentPaths(fetch, 'DELETE'))
    .toEqual(['/api/connectors/1']);
});

test('trusting a connector’s read-only tools asks first, and untrusting does not', async () => {
  let trusted = false;

  const fetch = stubFetch((_, init) => {
    if (init?.method === 'PUT' && typeof init.body === 'string') {
      trusted = JSON.parse(init.body).readOnly;
    }

    return Response.json({
      connectors: [{ ...connector, trustReadOnly: trusted }],
    });
  });

  const { screen } = await renderWithQuery(<Connectors />);

  const trust = async () => {
    await screen.getByRole('button', { name: 'Options for foo' }).click();

    return screen.getByRole('menuitemcheckbox', {
      name: 'Trust read-only tools',
    });
  };

  await (await trust()).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Trust' })
    .click();

  const item = await trust();

  await expect.element(item).toHaveAttribute('aria-checked', 'true');

  await item.click();

  await expect
    .poll(() => sent(fetch, 'PUT'))
    .toEqual([
      ['PUT', '/api/connectors/1/trust', '{"readOnly":true}'],
      ['PUT', '/api/connectors/1/trust', '{"readOnly":false}'],
    ]);
});

test('a connector added after its dialog closed is not offered again', async () => {
  const created = Promise.withResolvers<Response>();

  stubFetch((_, init) =>
    init?.method === 'POST'
      ? created.promise
      : Response.json({ connectors: [] })
  );

  const { screen } = await renderWithQuery(<Connectors />);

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

  const { screen } = await renderWithQuery(
    <>
      <Connectors />
      <Toaster />
    </>
  );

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
