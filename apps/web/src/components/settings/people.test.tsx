import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { People } from './people';

const invite = {
  createdAt: '2026-01-02T12:00:00.000Z',
  email: 'foo@bar.com',
  id: 7,
};

const person = {
  admin: true,
  email: 'baz@bar.com',
  id: 'baz',
  image: null,
  limit: null,
  name: 'Baz',
  spent: 42,
  suspended: false,
};

function stubPeople(initial: (typeof invite)[]) {
  let invites = initial;

  return stubFetch((_, init) => {
    if (init?.method === 'POST') {
      invites = [invite];
    }

    if (init?.method === 'DELETE') {
      invites = [];
    }

    return Response.json({
      invites,
      people: [person],
      removed: [],
    });
  });
}

test('inviting someone lists them and offers a link to copy', async () => {
  const copy = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);

  const fetch = stubPeople([]);

  const { screen } = await renderWithQuery(
    <>
      <People />
      <Toaster />
    </>
  );

  await expect.element(screen.getByText('Admin · baz@bar.com')).toBeVisible();

  await screen.getByRole('button', { name: 'Invite person' }).click();
  await screen.getByLabelText('Email').fill('foo@bar.com');
  await screen.getByRole('button', { exact: true, name: 'Invite' }).click();

  await expect
    .element(screen.getByText('foo@bar.com can now sign in.'))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Copy link' }).click();

  await expect.element(screen.getByText('Link copied.')).toBeVisible();
  await expect.element(screen.getByText('Invited Jan 2')).toBeVisible();

  const [, init] = fetch.mock.calls.at(-1) ?? [];

  expect([
    copy.mock.calls,
    typeof init?.body === 'string' && JSON.parse(init.body),
  ]).toEqual([[[window.location.origin]], { email: 'foo@bar.com' }]);
});

test('canceling an invite removes it', async () => {
  const fetch = stubPeople([invite]);

  const { screen } = await renderWithQuery(<People />);

  await screen.getByRole('button', { name: 'Options for foo@bar.com' }).click();

  await screen.getByRole('menuitem', { name: 'Cancel invite' }).click();

  await expect.element(screen.getByText('foo@bar.com')).not.toBeInTheDocument();

  expect(
    fetch.mock.calls.flatMap(([input, init]) =>
      init?.method === 'DELETE' ? [requestUrl(input).pathname] : []
    )
  ).toEqual(['/api/people/invites/7']);
});

test('someone can be suspended and let back in', async () => {
  let suspended = false;

  const fetch = stubFetch((_, init) => {
    if (init?.method === 'PATCH') {
      suspended = !suspended;
    }

    return Response.json({
      invites: [],
      people: [
        person,
        { ...person, admin: false, name: 'Foo', id: 'foo', suspended },
      ],
      removed: [],
    });
  });

  const { screen } = await renderWithQuery(<People />);

  const options = screen.getByRole('button', { name: 'Options for Foo' });

  await options.click();
  await screen.getByRole('menuitem', { name: 'Suspend' }).click();
  await screen.getByRole('button', { name: 'Suspend' }).click();

  const label = screen.getByText('Suspended · baz@bar.com');

  await expect.element(label).toBeVisible();

  await options.click();
  await screen.getByRole('menuitem', { name: 'Restore access' }).click();

  await expect.element(label).not.toBeInTheDocument();

  expect(
    fetch.mock.calls.flatMap(([input, init]) =>
      init?.method === 'PATCH' ? [[requestUrl(input).pathname, init.body]] : []
    )
  ).toEqual([
    ['/api/people/foo', '{"suspended":true}'],
    ['/api/people/foo', '{"suspended":false}'],
  ]);
});

test('a person’s spending is shown and their limit can be changed', async () => {
  let limit = 20;

  stubFetch((_, init) => {
    if (typeof init?.body === 'string') {
      ({ limit } = JSON.parse(init.body));
    }

    return Response.json({
      invites: [],
      people: [
        person,
        { ...person, admin: false, id: 'foo', limit, name: 'Foo', spent: 3 },
      ],
      removed: [],
    });
  });

  const { screen } = await renderWithQuery(<People />);

  await expect.element(screen.getByText('$3.00 of $20.00')).toBeVisible();

  await screen.getByRole('button', { name: 'Options for Foo' }).click();
  await screen.getByRole('menuitem', { name: 'Change limit' }).click();
  await screen.getByLabelText('Monthly limit in US dollars').fill('30');
  await screen.getByRole('button', { name: 'Save' }).click();

  await expect.element(screen.getByText('$3.00 of $30.00')).toBeVisible();
});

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

  expect(
    fetch.mock.calls
      .flatMap(([input, init]) =>
        init?.method
          ? [[init.method, requestUrl(input).pathname, init.body]]
          : []
      )
      .filter(([method]) => method !== 'GET')
  ).toEqual([
    ['PATCH', '/api/people/foo', '{"removed":true}'],
    ['PATCH', '/api/people/foo', '{"removed":false}'],
    ['PATCH', '/api/people/foo', '{"removed":true}'],
    ['DELETE', '/api/people/foo', undefined],
  ]);
});
