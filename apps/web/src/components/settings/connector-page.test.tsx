import { connector } from '@/test/connectors';
import { renderWithRouter, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Settings } from './settings';

vi.mock('@/lib/data/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/auth')>()),
  useUser: () => ({ email: 'foo@bar.com', id: 'foo', name: 'foo' }),
}));

const path = '/settings?section=connectors';

test('a connector opens on its own page, and going back returns to the list', async () => {
  stubFetch(() => Response.json({ connectors: [connector] }));

  const { router, screen } = await renderWithRouter(Settings, {
    path: '/library',
  });

  const open = async () => {
    await screen.getByText('foo').click();

    await expect
      .element(screen.getByRole('heading', { level: 1, name: 'foo' }))
      .toBeVisible();
  };

  router.history.push(path);

  await open();

  await screen
    .getByRole('link', { exact: true, name: 'Connectors' })
    .last()
    .click();

  await expect.poll(() => router.state.location.href).toBe(path);

  await open();

  await screen.getByRole('link', { name: 'Back to chat' }).click();

  await expect.poll(() => router.state.location.href).toBe('/library');
});

test('deleting a connector asks first and returns to the list', async () => {
  const fetch = stubFetch(() => Response.json({ connectors: [connector] }));

  const { router, screen } = await renderWithRouter(Settings, {
    path: `${path}&connector=1`,
  });

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete' })
    .click();

  await expect.poll(() => router.state.location.href).toBe(path);

  expect(sentPaths(fetch, 'DELETE')).toEqual(['/api/connectors/1']);
});

test('a connector deleted after leaving its page takes you nowhere', async () => {
  const deleted = Promise.withResolvers<Response>();

  stubFetch((_, init) =>
    init?.method === 'DELETE'
      ? deleted.promise
      : Response.json({ connectors: [connector] })
  );

  const { client, router, screen } = await renderWithRouter(Settings, {
    path: '/library',
  });

  router.history.push(path);

  await screen.getByText('foo').click();
  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete' })
    .click();
  await screen.getByRole('link', { name: 'Back to chat' }).click();

  await expect.poll(() => router.state.location.href).toBe('/library');

  deleted.resolve(Response.json({ connectors: [] }));

  await expect.poll(() => client.isMutating()).toBe(0);

  expect(router.state.location.href).toBe('/library');
});
