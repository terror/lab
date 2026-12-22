import { renderWithQuery, requestUrl, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { People } from './people';

const invite = {
  createdAt: '2026-01-02T12:00:00.000Z',
  email: 'foo@bar.com',
  id: 7,
};

const person = { admin: true, email: 'baz@bar.com', image: null, name: 'Baz' };

function stubPeople(initial: (typeof invite)[]) {
  let invites = initial;

  return stubFetch((_, init) => {
    if (init?.method === 'POST') {
      invites = [invite];
    }

    if (init?.method === 'DELETE') {
      invites = [];
    }

    return Response.json({ invites, people: [person] });
  });
}

test('inviting someone lists them and offers the link to send', async () => {
  const copy = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);

  const fetch = stubPeople([]);

  const { screen } = await renderWithQuery(<People />);

  await expect.element(screen.getByText('baz@bar.com')).toBeVisible();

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

  await screen
    .getByRole('button', { name: 'Cancel invite for foo@bar.com' })
    .click();

  await expect.element(screen.getByText('foo@bar.com')).not.toBeInTheDocument();

  expect(
    fetch.mock.calls.flatMap(([input, init]) =>
      init?.method === 'DELETE' ? [requestUrl(input).pathname] : []
    )
  ).toEqual(['/api/people/invites/7']);
});
