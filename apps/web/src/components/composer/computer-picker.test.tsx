import { computerQueryOptions } from '@/lib/data/computer';
import { renderWithQuery, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { ComputerPicker } from './computer-picker';

async function open(status: object) {
  stubFetch(() => Response.json(status));

  const { client, screen } = await renderWithQuery(
    <ComputerPicker onChange={vi.fn()} value='cloud' />
  );

  await expect
    .poll(() => client.getQueryData(computerQueryOptions.queryKey))
    .toEqual(status);

  return screen;
}

async function shown(status: object) {
  const screen = await open(status);

  const { textContent } = screen.container;

  await screen.unmount();

  return textContent;
}

const mac = { connected: false, folder: '/Users/foo/bar', name: 'Baz' };

test('a Mac that isn’t connected can’t be picked', async () => {
  const screen = await open({ mac, provider: 'foo' });

  await screen
    .getByRole('button', { name: 'Computer: Lab’s computer' })
    .click();

  const option = screen.getByRole('menuitemradio', { name: /^Your Mac/ });

  await expect.element(option).toBeDisabled();
  await expect
    .element(option)
    .toHaveTextContent('Your MacOpen the Lab app on Baz.');
});

test('with one computer there is nothing to pick', async () => {
  expect([
    await shown({ mac: null, provider: 'foo' }),
    await shown({ mac, provider: null }),
  ]).toEqual(['', '']);
});
