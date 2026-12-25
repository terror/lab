import { renderWithQuery, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Providers } from './providers';

test('deleting a provider names what it stores and asks first', async () => {
  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/providers'
      ? Response.json({
          providers: [
            {
              configured: true,
              fields: [
                { id: 'apiKey', label: 'Access token', secret: true },
                { id: 'bob', label: 'Team ID', secret: false },
              ],
              id: 'foo',
              kind: 'model',
              kindLabel: 'bar',
              name: 'baz',
            },
          ],
        })
      : new Response(null, { status: 204 })
  );

  const { screen } = await renderWithQuery(<Providers />);

  await expect.element(screen.getByText('Access token, Team ID')).toBeVisible();

  await screen.getByRole('button', { name: 'Options for baz' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();

  await expect
    .element(screen.getByRole('alertdialog'))
    .toHaveAccessibleDescription(
      'Lab will delete the saved access token and team ID for baz. This can’t be undone.'
    );

  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete' })
    .click();

  await expect
    .poll(() => sentPaths(fetch, 'DELETE'))
    .toEqual(['/api/providers/foo']);
});

test('a provider is picked by searching for it, and picking another clears an error', async () => {
  stubFetch((_, init) =>
    init?.method === 'PUT'
      ? Response.json({ error: 'qux' }, { status: 400 })
      : Response.json({
          providers: [
            {
              configured: false,
              fields: [
                { id: 'apiKey', label: 'API key', secret: true },
                { id: 'token', label: 'Access token', secret: true },
              ],
              id: 'foo',
              kind: 'model',
              kindLabel: 'bar',
              name: 'Foo',
            },
            {
              configured: false,
              fields: [],
              id: 'baz',
              kind: 'model',
              kindLabel: 'bar',
              name: 'Baz',
            },
          ],
        })
  );

  const { screen } = await renderWithQuery(<Providers />);

  await screen.getByRole('button', { name: 'Add provider' }).click();
  await screen.getByRole('combobox', { name: 'Search providers' }).fill('fo');

  await expect
    .element(screen.getByRole('option', { name: 'Baz' }))
    .not.toBeInTheDocument();

  await screen.getByRole('option', { name: 'Foo' }).click();

  expect(
    ['API key', 'Access token'].map((label) =>
      screen.getByLabelText(label).element().getAttribute('placeholder')
    )
  ).toEqual(['Paste your Foo API key', 'Paste your Foo access token']);

  await screen.getByLabelText('API key').fill('bar');
  await screen.getByLabelText('Access token').fill('bar');
  await screen.getByRole('button', { name: 'Add', exact: true }).click();

  await expect.element(screen.getByText('qux')).toBeVisible();

  await screen.getByRole('button', { name: 'Change' }).click();
  await screen.getByRole('option', { name: 'Baz' }).click();

  await expect.element(screen.getByText('qux')).not.toBeInTheDocument();
});

test('a provider saved after its dialog closed leaves the next one open', async () => {
  const saved = Promise.withResolvers<Response>();

  const provider = {
    configured: true,
    fields: [{ id: 'apiKey', label: 'API key', secret: true }],
    kind: 'model',
    kindLabel: 'bar',
  };

  const fetch = stubFetch((_, init) =>
    init?.method === 'PUT'
      ? saved.promise
      : Response.json({
          providers: [
            { ...provider, id: 'foo', name: 'Foo' },
            { ...provider, id: 'baz', name: 'Baz' },
          ],
        })
  );

  const { screen } = await renderWithQuery(<Providers />);

  await screen.getByRole('button', { name: 'Edit Foo' }).click();
  await screen.getByLabelText('API key').fill('bar');
  await screen.getByRole('button', { name: 'Save' }).click();
  await userEvent.keyboard('{Escape}');
  await screen.getByRole('button', { name: 'Edit Baz' }).click();
  await screen.getByLabelText('API key').fill('qux');

  const loads = fetch.mock.calls.length;

  saved.resolve(new Response(null, { status: 204 }));

  await expect.poll(() => fetch.mock.calls.length).toBeGreaterThan(loads);
  await expect.element(screen.getByLabelText('API key')).toHaveValue('qux');
});
