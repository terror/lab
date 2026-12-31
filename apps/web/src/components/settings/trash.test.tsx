import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { expect, test } from 'vitest';

import { Trash } from './trash';

test('a trashed chat can be restored, and the trash emptied', async () => {
  const fetch = stubFetch(({ pathname }) =>
    pathname === '/api/trash'
      ? Response.json({
          items: [
            {
              deletedAt: '2026-01-02T00:00:00.000Z',
              id: 7,
              kind: 'conversation',
              title: 'foo',
            },
          ],
        })
      : new Response(null, { status: 204 })
  );

  const { screen } = await renderWithQuery(<Trash />);

  await screen.getByRole('button', { name: 'Restore foo' }).click();
  await screen.getByRole('button', { name: 'Empty Trash' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Empty Trash' })
    .click();

  await expect
    .poll(() => sent(fetch, 'DELETE', 'PATCH', 'POST', 'PUT'))
    .toEqual([
      ['POST', '/api/trash/conversation/7/restore', undefined],
      ['DELETE', '/api/trash', undefined],
    ]);
});

test('emptying the trash shows the empty state once the rows are gone', async () => {
  const emptied = Promise.withResolvers<void>();

  let items = [
    {
      deletedAt: '2026-01-02T00:00:00.000Z',
      id: 7,
      kind: 'conversation',
      title: 'foo',
    },
  ];

  stubFetch(async ({ pathname }, init) => {
    if (init?.method === 'DELETE') {
      await emptied.promise;

      items = [];

      return Response.json({ chats: [], failed: 0 });
    }

    return pathname === '/api/trash'
      ? Response.json({ items })
      : Response.json({ preferences: {} });
  });

  const { screen } = await renderWithQuery(<Trash />);

  await screen.getByRole('button', { name: 'Empty Trash' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Empty Trash' })
    .click();

  await expect
    .element(screen.getByRole('button', { name: 'Restore foo' }))
    .toBeDisabled();

  emptied.resolve();

  await expect.element(screen.getByText('Nothing to throw out')).toBeVisible();
  await expect.element(screen.getByText('foo')).not.toBeInTheDocument();
});

test('emptying the trash says how much couldn’t be deleted', async () => {
  stubFetch((_, init) =>
    Response.json(
      init?.method === 'DELETE'
        ? { chats: [], failed: 1 }
        : {
            items: [
              {
                deletedAt: '2026-01-02T00:00:00.000Z',
                id: 7,
                kind: 'conversation',
                title: 'foo',
              },
            ],
          }
    )
  );

  const { screen } = await renderWithQuery(
    <>
      <Trash />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Empty Trash' }).click();
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Empty Trash' })
    .click();

  await expect
    .element(screen.getByText('Couldn’t delete 1 item. Try again later.'))
    .toBeVisible();
});

test('a project deleted forever leaves at once and comes back if that fails', async () => {
  const deleted = Promise.withResolvers<Response>();

  stubFetch(({ pathname }) =>
    pathname === '/api/trash'
      ? Response.json({
          items: [
            {
              deletedAt: '2026-01-02T00:00:00.000Z',
              id: 7,
              kind: 'project',
              title: 'foo',
            },
          ],
        })
      : deleted.promise
  );

  const { screen } = await renderWithQuery(<Trash />);

  await screen.getByRole('button', { name: 'Options for foo' }).click();
  await screen.getByRole('menuitem', { name: 'Delete forever' }).click();
  await expect
    .element(screen.getByRole('alertdialog', { name: 'Delete foo forever?' }))
    .toHaveAccessibleDescription(
      'Its chats, files, and memories will be permanently deleted too. Any apps made in it stay in your Library. This can’t be undone.'
    );
  await screen
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Delete forever' })
    .click();

  await expect.element(screen.getByText('Nothing to throw out')).toBeVisible();

  deleted.resolve(new Response(null, { status: 500 }));

  await expect
    .element(screen.getByRole('button', { name: 'Restore foo' }))
    .toBeEnabled();
});

test('the trash loads again after a failed load', async () => {
  const state = { failing: true };

  stubFetch(() =>
    state.failing
      ? new Response(null, { status: 500 })
      : Response.json({ items: [] })
  );

  const { screen } = await renderWithQuery(<Trash />);

  const retry = screen.getByRole('button', { name: 'Retry' });

  await expect.element(retry).toBeVisible();

  state.failing = false;

  await retry.click();

  await expect.element(screen.getByText('Nothing to throw out')).toBeVisible();
});
