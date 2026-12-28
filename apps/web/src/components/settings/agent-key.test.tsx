import { renderWithQuery, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { AgentKey } from './agent-key';

test('a key is created, shown once with its command, and deleted after asking', async () => {
  const createdAt = new Date(2026, 0, 2).toISOString();

  let key: { createdAt: string; usedAt: string | null } | null = null;

  const fetch = stubFetch(async (_, init) => {
    if (init?.method === 'POST') {
      key = { createdAt, usedAt: null };

      return Response.json({ key: 'foo' }, { status: 201 });
    }

    if (init?.method === 'DELETE') {
      key = null;
    }

    return Response.json({ key });
  });

  const { screen } = await renderWithQuery(<AgentKey />);

  const create = screen.getByRole('button', { name: 'Create key' });

  const command = screen.getByText(
    `claude mcp add --scope user --transport http lab ${window.location.origin}/api/mcp --header "Authorization: Bearer foo"`
  );

  await create.click();

  await expect.element(command).toBeVisible();
  await expect
    .element(screen.getByText(/^Created .+\. Not used yet\.$/))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Delete key' }).click();

  expect(sentPaths(fetch, 'DELETE')).toEqual([]);

  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete key' })
    .click();

  await expect.element(create).toBeEnabled();
  expect(command.query()).toBeNull();
  expect(sentPaths(fetch, 'DELETE')).toEqual(['/api/mcp/key']);
});

test('a used key says when it was last used', async () => {
  const date = new Date(2026, 0, 2).toISOString();

  stubFetch(async () =>
    Response.json({ key: { createdAt: date, usedAt: date } })
  );

  const { screen } = await renderWithQuery(<AgentKey />);

  await expect.element(screen.getByText(/^Last used .+\.$/)).toBeVisible();
});
