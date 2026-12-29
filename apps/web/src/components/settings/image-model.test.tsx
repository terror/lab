import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { ImageModel } from './image-model';

test('the admin picks the model that makes images', async () => {
  let chosen = 'foo';
  let broken = true;

  const fetch = stubFetch((_, init) => {
    if (init?.method === 'PUT') {
      chosen = 'bar';

      return new Response(null, { status: 204 });
    }

    return broken
      ? Response.json({ error: 'baz' }, { status: 400 })
      : Response.json({
          chosen,
          models: [
            { id: 'foo', name: 'Foo', price: 0.5 },
            { id: 'bar', name: 'Bar', price: 0.0336 },
          ],
        });
  });

  const { screen } = await renderWithQuery(<ImageModel />);

  await expect
    .element(screen.getByText('Couldn’t load image models.'))
    .toBeVisible();

  broken = false;

  await screen.getByRole('button', { name: 'Retry' }).click();
  await screen.getByRole('button', { name: 'Image model: Foo' }).click();

  await expect.element(screen.getByText('About $0.034 an image')).toBeVisible();

  await screen.getByRole('menuitemradio', { name: /^Bar/ }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Image model: Bar' }))
    .toBeVisible();

  expect(sent(fetch, 'PUT')).toEqual([
    ['PUT', '/api/workspace/image-model', JSON.stringify({ id: 'bar' })],
  ]);
});
