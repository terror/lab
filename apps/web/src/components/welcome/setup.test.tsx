import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';

import { Setup } from './setup';

const provider = {
  configured: false,
  fields: [{ id: 'apiKey', label: 'API key', secret: true }],
  kind: 'model',
  kindLabel: 'Models',
};

function EditedSetup() {
  const [editing, setEditing] = useState<string>();

  return (
    <Setup
      editing={editing}
      onContinue={() => undefined}
      onEdit={setEditing}
      ready={false}
    />
  );
}

test('a provider connects in place, also when the list can’t be loaded again', async () => {
  const providers = [
    { ...provider, configured: true, id: 'foo', name: 'Foo' },
    { ...provider, id: 'bar', name: 'Bar' },
    { ...provider, configured: true, id: 'baz', kind: 'search', name: 'Baz' },
    { ...provider, id: 'anthropic', name: 'Anthropic' },
  ];

  const list = vi
    .fn(() => new Response(null, { status: 400 }))
    .mockImplementationOnce(() => Response.json({ providers }));

  const fetch = stubFetch(({ pathname }, init) =>
    init?.method !== 'PUT' && pathname === '/api/providers'
      ? list()
      : new Response(null, { status: 204 })
  );

  const { client, screen } = await renderWithQuery(<EditedSetup />);

  await screen.getByRole('button', { name: 'Connect Anthropic' }).click();

  const key = screen.getByLabelText('API key');

  await expect.element(key).toHaveFocus();

  await key.fill('qux');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect.element(screen.getByRole('status').first()).toHaveFocus();

  expect(
    screen
      .getByRole('listitem')
      .elements()
      .slice(-2)
      .map((row) => row.textContent)
  ).toEqual(['AnthropicClaude modelsConnected', 'FFooModelsConnected']);

  expect(sent(fetch, 'PUT')).toEqual([
    [
      'PUT',
      '/api/providers/anthropic',
      JSON.stringify({ method: 'api_key', onlyNew: true, apiKey: 'qux' }),
    ],
  ]);

  await expect.poll(() => client.getMutationCache().getAll()).toEqual([]);
});
