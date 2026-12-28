import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { person } from '@/test/people';
import { expect, test, vi } from 'vitest';

import { People } from './people';

const invite = {
  createdAt: '2026-01-02T12:00:00.000Z',
  email: 'foo@bar.com',
  id: 7,
};

test('inviting someone lists them and offers a link to copy', async () => {
  const copy = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);

  const fetch = stubFetch((_, init) =>
    Response.json({
      invites: init?.method === 'POST' ? [invite] : [],
      people: [person],
      removed: [],
    })
  );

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

test('a canceled invite comes back with Undo, even after leaving the page', async () => {
  const canceled = Promise.withResolvers<Response>();

  const fetch = stubFetch((_, init) =>
    init?.method === 'DELETE'
      ? canceled.promise
      : Response.json({ invites: [invite], people: [person], removed: [] })
  );

  const { screen } = await renderWithQuery(
    <>
      <People />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Options for foo@bar.com' }).click();
  await screen.getByRole('menuitem', { name: 'Cancel invite' }).click();
  await screen.rerender(<Toaster />);

  canceled.resolve(
    Response.json({ invites: [], people: [person], removed: [] })
  );

  await screen.getByRole('button', { name: 'Undo' }).click();

  await expect
    .poll(() => sent(fetch, 'DELETE', 'POST'))
    .toEqual([
      ['DELETE', '/api/people/invites/7', undefined],
      ['POST', '/api/people/invites', '{"email":"foo@bar.com"}'],
    ]);
});
