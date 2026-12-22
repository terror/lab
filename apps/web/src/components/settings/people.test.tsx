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

function stubPeople(initial: (typeof invite)[], canEmail = false) {
  let invites = initial;

  return stubFetch((_, init) => {
    if (init?.method === 'POST') {
      invites = [invite];
    }

    if (init?.method === 'DELETE') {
      invites = [];
    }

    return Response.json({
      canEmail,
      emailed: canEmail,
      invites,
      people: [person],
    });
  });
}

test('inviting someone lists them and offers the link to send', async () => {
  const copy = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);

  const fetch = stubPeople([]);

  const { screen } = await renderWithQuery(<People />);

  await expect.element(screen.getByText('Admin · baz@bar.com')).toBeVisible();

  await screen.getByRole('button', { name: 'Invite person' }).click();
  await screen.getByLabelText('Email').fill('foo@bar.com');
  await screen.getByRole('button', { exact: true, name: 'Invite' }).click();
  await screen.getByRole('button', { name: 'Copy link' }).click();

  await expect
    .element(screen.getByRole('button', { name: 'Copied' }))
    .toBeVisible();

  await screen.getByRole('button', { name: 'Done' }).click();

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

test('an emailed invite says so and can be sent again', async () => {
  const fetch = stubPeople([], true);

  const { screen } = await renderWithQuery(<People />);

  await screen.getByRole('button', { name: 'Invite person' }).click();
  await screen.getByLabelText('Email').fill('foo@bar.com');
  await screen.getByRole('button', { exact: true, name: 'Invite' }).click();

  await expect
    .element(
      screen.getByText('Lab emailed foo@bar.com a link to sign in with Google.')
    )
    .toBeVisible();

  await screen.getByRole('button', { name: 'Done' }).click();
  await screen.getByRole('button', { name: 'Options for foo@bar.com' }).click();
  await screen.getByRole('menuitem', { name: 'Resend email' }).click();

  await expect
    .poll(() => requestUrl(fetch.mock.calls.at(-1)?.[0] ?? '').pathname)
    .toBe('/api/people/invites/7/email');
});

test('someone can be suspended and let back in', async () => {
  let suspended = false;

  const fetch = stubFetch((_, init) => {
    if (init?.method === 'PATCH') {
      suspended = !suspended;
    }

    return Response.json({
      canEmail: false,
      invites: [],
      people: [
        person,
        { ...person, admin: false, name: 'Foo', id: 'foo', suspended },
      ],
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
      canEmail: false,
      invites: [],
      people: [
        person,
        { ...person, admin: false, id: 'foo', limit, name: 'Foo', spent: 3 },
      ],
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
