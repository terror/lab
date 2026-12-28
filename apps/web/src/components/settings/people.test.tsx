import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { person } from '@/test/people';
import { expect, test } from 'vitest';

import { People } from './people';

test('someone can be removed, brought back, or deleted right away', async () => {
  const foo = { ...person, admin: false, id: 'foo', name: 'Foo' };

  let state = 'active';

  const fetch = stubFetch((_, init) => {
    if (init?.method === 'PATCH') {
      state = init.body === '{"removed":true}' ? 'removed' : 'active';
    }

    if (init?.method === 'DELETE') {
      state = 'deleted';
    }

    return Response.json({
      invites: [],
      people: state === 'active' ? [person, foo] : [person],
      removed:
        state === 'removed'
          ? [{ ...foo, deletesAt: '2026-01-02T12:00:00.000Z' }]
          : [],
    });
  });

  const { screen } = await renderWithQuery(<People />);

  const options = screen.getByRole('button', { name: 'Options for Foo' });
  const deletion = screen.getByText('Deletes on Jan 2');

  const remove = async () => {
    await options.click();
    await screen.getByRole('menuitem', { name: 'Remove' }).click();
    await screen.getByRole('button', { name: 'Remove' }).click();
    await expect.element(deletion).toBeVisible();
  };

  await remove();

  await options.click();
  await screen.getByRole('menuitem', { name: 'Restore access' }).click();
  await expect.element(deletion).not.toBeInTheDocument();

  await remove();

  await options.click();
  await screen.getByRole('menuitem', { name: 'Delete forever' }).click();
  await screen.getByRole('button', { name: 'Delete forever' }).click();
  await expect.element(options).not.toBeInTheDocument();

  expect(sent(fetch, 'DELETE', 'PATCH', 'POST', 'PUT')).toEqual([
    ['PATCH', '/api/people/foo', '{"removed":true}'],
    ['PATCH', '/api/people/foo', '{"removed":false}'],
    ['PATCH', '/api/people/foo', '{"removed":true}'],
    ['DELETE', '/api/people/foo', undefined],
  ]);
});
