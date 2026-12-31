import { renderWithQuery, sentPaths, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Invite } from './invite';

async function invite(passwords: boolean) {
  const copy = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);

  const old = {
    createdAt: new Date(0).toISOString(),
    email: 'foo@bar.com',
    id: 1,
  };

  const invites = [old];

  const fetch = stubFetch(({ pathname }, init) => {
    if (pathname === '/api/sign-in') {
      return Response.json({ passwords });
    }

    if (pathname === '/api/people/links') {
      return Response.json({ link: 'qux' });
    }

    if (init?.method === 'POST') {
      invites.push({ ...old, email: 'baz@bar.com', id: 2 });
    }

    return Response.json({ invites, people: [], removed: [] });
  });

  const { client, screen } = await renderWithQuery(
    <Invite leaving={false} onContinue={() => undefined} />
  );

  await screen.getByLabelText('Email').fill('Baz@bar.com');
  await screen.getByRole('button', { name: 'Invite' }).click();
  await screen
    .getByRole('button', { name: 'Copy link for baz@bar.com' })
    .click();

  await expect.poll(() => copy.mock.calls).toHaveLength(1);

  await client.invalidateQueries();

  return {
    buttons: screen
      .getByRole('list', { name: 'Invited' })
      .getByRole('button')
      .elements()
      .map((button) => button.getAttribute('aria-label')),
    copied: copy.mock.calls,
    posts: sentPaths(fetch, 'POST'),
  };
}

test('with passwords, someone just invited gets a sign-in link and older links stay', async () => {
  expect(await invite(true)).toEqual({
    buttons: ['New sign-in link for foo@bar.com', 'Copy link for baz@bar.com'],
    copied: [['qux']],
    posts: ['/api/people/invites', '/api/people/links'],
  });
});

test('without passwords, everyone invited gets the address of Lab', async () => {
  expect(await invite(false)).toEqual({
    buttons: ['Copy link for foo@bar.com', 'Copy link for baz@bar.com'],
    copied: [[window.location.origin]],
    posts: ['/api/people/invites'],
  });
});
