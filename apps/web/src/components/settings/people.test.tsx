import { PresenceBeat } from '@/lib/data/presence';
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
          ? [
              {
                ...foo,
                deletesAt: `${new Date().getFullYear()}-01-02T12:00:00.000Z`,
              },
            ]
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

test('people show whether they’re around, unless they’re suspended', async () => {
  const people = [
    person,
    { ...person, id: 'foo', name: 'Foo' },
    { ...person, id: 'bar', name: 'Bar' },
    { ...person, id: 'qux', name: 'Qux', suspended: true },
  ];

  stubFetch(({ pathname }) =>
    Response.json(
      pathname === '/api/presence'
        ? { people: { baz: 'online', foo: 'away' } }
        : { invites: [], people, removed: [] }
    )
  );

  const { screen } = await renderWithQuery(
    <>
      <PresenceBeat />
      <People />
    </>
  );

  await expect.element(screen.getByText('Online')).toBeVisible();

  expect(
    [...screen.container.querySelectorAll('li')].map((row) => [
      row.querySelector<HTMLElement>('[data-slot=dot]')?.dataset.tone,
      row.querySelector('span > span > span + span')?.textContent,
    ])
  ).toEqual([
    ['online', 'Online'],
    ['away', 'Away'],
    ['off', 'Offline'],
    [undefined, undefined],
  ]);
});
