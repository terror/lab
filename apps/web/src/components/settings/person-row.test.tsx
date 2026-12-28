import { renderWithQuery, sent, stubFetch } from '@/test/helpers';
import { person } from '@/test/people';
import { expect, test } from 'vitest';

import { People } from './people';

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

  expect(sent(fetch, 'PATCH')).toEqual([
    ['PATCH', '/api/people/foo', '{"suspended":true}'],
    ['PATCH', '/api/people/foo', '{"suspended":false}'],
  ]);
});
