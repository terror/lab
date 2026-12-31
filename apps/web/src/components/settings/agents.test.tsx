import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sent, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Agents } from './agents';

test('a connected agent can be allowed to make changes', async () => {
  const date = new Date(2026, 0, 2).toISOString();

  const agent = { connectedAt: date, id: 'foo', name: 'bar', usedAt: null };

  const fetch = stubFetch(async (_, init) =>
    Response.json({ agents: [{ ...agent, changes: init?.method === 'PUT' }] })
  );

  const { screen } = await renderWithQuery(<Agents />);

  const changes = screen.getByRole('switch', {
    name: /^Can also make changes/,
  });

  await changes.click();

  await expect.element(changes).toBeChecked();

  expect(sent(fetch, 'PUT')).toEqual([
    ['PUT', '/api/mcp/agents/foo', JSON.stringify({ changes: true })],
  ]);
});

test('an agent that makes changes can be given full control', async () => {
  const agent = {
    changes: true,
    connectedAt: new Date(2026, 0, 2).toISOString(),
    control: false,
    id: 'foo',
    name: 'bar',
    usedAt: null,
  };

  const fetch = stubFetch(async (_, init) =>
    Response.json({ agents: [{ ...agent, control: init?.method === 'PUT' }] })
  );

  const { screen } = await renderWithQuery(<Agents />);

  const control = screen.getByRole('switch', { name: /^Full control/ });

  await control.click();

  await expect.element(control).toBeChecked();

  expect(sent(fetch, 'PUT')).toEqual([
    ['PUT', '/api/mcp/agents/foo', JSON.stringify({ control: true })],
  ]);
});

test('connected agents can be disconnected after asking', async () => {
  const date = new Date(2026, 0, 2).toISOString();

  const agent = {
    changes: false,
    connectedAt: date,
    id: 'foo',
    name: 'bar',
    usedAt: null,
  };

  const fetch = stubFetch(async (_, init) =>
    Response.json({ agents: init?.method === 'DELETE' ? [] : [agent] })
  );

  const { screen } = await renderWithQuery(
    <>
      <Agents />
      <Toaster />
    </>
  );

  const disconnect = screen.getByRole('button', { name: 'Disconnect bar' });

  await disconnect.click();

  expect(sentPaths(fetch, 'DELETE')).toEqual([]);

  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Disconnect' })
    .click();

  await expect.element(screen.getByText('bar disconnected.')).toBeVisible();
  await expect.element(disconnect).not.toBeInTheDocument();
  expect(sentPaths(fetch, 'DELETE')).toEqual(['/api/mcp/agents/foo']);
});
