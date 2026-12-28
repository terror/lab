import { renderWithQuery, stubFetch } from '@/test/helpers';
import { person } from '@/test/people';
import { expect, test } from 'vitest';

import { People } from './people';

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
