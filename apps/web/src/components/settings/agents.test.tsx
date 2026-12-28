import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Agents } from './agents';

test('connected agents can be disconnected after asking', async () => {
  const date = new Date(2026, 0, 2).toISOString();

  const agent = { connectedAt: date, id: 'foo', name: 'bar', usedAt: null };

  const fetch = stubFetch(async (_, init) =>
    Response.json({ agents: init?.method === 'DELETE' ? [] : [agent] })
  );

  const { screen } = await renderWithQuery(
    <>
      <Agents />
      <Toaster />
    </>
  );

  await expect
    .element(
      screen.getByText(
        `claude mcp add --scope user --transport http lab ${window.location.origin}/api/mcp && claude mcp login lab`
      )
    )
    .toBeVisible();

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
