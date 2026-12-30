import { Toaster } from '@/components/ui/sonner';
import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { person } from '@/test/people';
import { expect, test, vi } from 'vitest';

import { People } from './people';

test('where people use passwords, an invite and a reset each give a link', async () => {
  const copy = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue(undefined);

  const member = { ...person, admin: false, email: 'bar@foo.com', id: 'bar' };

  const fetch = stubFetch(({ pathname }) => {
    switch (pathname) {
      case '/api/people/links':
        return Response.json({ link: 'https://foo.com/set-password#bar' });
      case '/api/sign-in':
        return Response.json({ passwords: true });
      default:
        return Response.json({ invites: [], people: [member], removed: [] });
    }
  });

  const { screen } = await renderWithQuery(
    <>
      <People />
      <Toaster />
    </>
  );

  await screen.getByRole('button', { name: 'Invite person' }).click();
  await screen.getByLabelText('Email').fill('Foo@bar.com');
  await screen.getByRole('button', { exact: true, name: 'Invite' }).click();
  await screen.getByRole('button', { name: 'Copy link' }).click();

  await expect.element(screen.getByText('Link copied.')).toBeVisible();

  await screen.getByRole('button', { name: 'Close' }).click();
  await screen
    .getByRole('button', { name: `Options for ${member.name}` })
    .click();
  await screen.getByRole('menuitem', { name: 'New sign-in link' }).click();

  await expect
    .element(screen.getByRole('textbox'))
    .toHaveValue('https://foo.com/set-password#bar');

  expect({ copied: copy.mock.calls, sent: sent(fetch, 'POST') }).toEqual({
    copied: [['https://foo.com/set-password#bar']],
    sent: [
      ['POST', '/api/people/invites', '{"email":"Foo@bar.com"}'],
      ['POST', '/api/people/links', '{"email":"foo@bar.com"}'],
      ['POST', '/api/people/links', '{"email":"bar@foo.com"}'],
    ],
  });
});
