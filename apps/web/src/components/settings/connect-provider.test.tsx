import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';

import { Providers } from './providers';

test('a provider is picked by searching for it, and keeps its key when saving fails', async () => {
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

  const { screen } = await renderWithQuery(
    <>
      <Providers />
      <Toaster />
    </>
  );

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

  await expect
    .element(screen.getByRole('dialog').getByRole('alert'))
    .toHaveTextContent('qux');
  await expect.element(screen.getByLabelText('API key')).toHaveValue('bar');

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

test('a provider is saved without the fields it marks as optional', async () => {
  const fetch = stubFetch((_, init) =>
    init?.method === 'PUT'
      ? new Response(null, { status: 204 })
      : Response.json({
          providers: [
            {
              configured: false,
              fields: [
                {
                  id: 'address',
                  label: 'Address',
                  placeholder: 'bar',
                  secret: false,
                  value: 'baz',
                },
                {
                  id: 'apiKey',
                  label: 'API key',
                  optional: true,
                  secret: true,
                },
              ],
              id: 'foo',
              kind: 'model',
              kindLabel: 'bar',
              name: 'Foo',
            },
          ],
        })
  );

  const { screen } = await renderWithQuery(<Providers />);

  await screen.getByRole('button', { name: 'Add provider' }).click();
  await screen.getByRole('option', { name: 'Foo' }).click();

  expect(
    ['Address', 'API key'].map((label) =>
      screen.getByLabelText(label).element().getAttribute('placeholder')
    )
  ).toEqual(['bar', 'Optional']);

  await screen.getByRole('button', { name: 'Add', exact: true }).click();

  await expect
    .poll(() =>
      fetch.mock.calls.flatMap(([, init]) =>
        init?.method === 'PUT' ? [JSON.parse(init.body as string)] : []
      )
    )
    .toEqual([{ method: 'api_key', settings: { address: 'baz' } }]);
});
