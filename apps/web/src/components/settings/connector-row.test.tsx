import { connector } from '@/test/connectors';
import { renderWithQuery, sent, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Connectors } from './connectors';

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

test('a connector whose API key does not work can get a new one', async () => {
  const fetch = stubFetch(() =>
    Response.json({
      connectors: [
        { ...connector, hasKey: true, status: 'unauthorized', tools: [] },
      ],
    })
  );

  const { screen } = await renderWithQuery(<Connectors />);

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
