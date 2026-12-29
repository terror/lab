import { connector } from '@/test/connectors';
import { renderWithRouter, sent, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Connectors } from './connectors';

test('a connector that cannot connect says why and can reconnect', async () => {
  const fetch = stubFetch(() =>
    Response.json({
      connectors: [{ ...connector, error: 'bar', status: 'error', tools: [] }],
    })
  );

  const { screen } = await renderWithRouter(Connectors);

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

  const { screen } = await renderWithRouter(Connectors);

  await expect
    .element(screen.getByRole('link', { name: 'Sign in' }))
    .toHaveAttribute('href', '/api/connectors/1/authorize');
});

test('a connector whose API key does not work can get a new one', async () => {
  const fetch = stubFetch(() =>
    Response.json({
      connectors: [
        { ...connector, hasKey: true, status: 'unauthorized', tools: [] },
      ],
    })
  );

  const { screen } = await renderWithRouter(Connectors);

  await expect
    .element(screen.getByText('This API key doesn’t work'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Change API key' }).click();
  await screen.getByLabelText('API key').fill('foo');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect
    .poll(() => sent(fetch, 'PUT'))
    .toEqual([['PUT', '/api/connectors/1/key', '{"apiKey":"foo"}']]);
});
