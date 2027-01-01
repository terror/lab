import { host } from '@/lib/host';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Root } from './root';

test('the message box for any app sends you to Lab to sign in', async () => {
  const invoke = vi.fn(async () => null);

  vi.stubGlobal('labDesktop', { commands: ['ask_open'], invoke });

  stubFetch(() => Response.json(null));

  const { screen } = await renderWithRouter(Root, { path: '/ask' });

  await screen.getByRole('button', { name: 'Open Lab' }).click();

  expect(invoke.mock.calls).toEqual([['ask_open', {}]]);
});

test('a page that hands out access stays empty in the panel', async () => {
  stubFetch(() => Response.json(null));

  const connect = await renderWithRouter(Root, { path: '/connect' });

  await expect
    .element(connect.screen.getByRole('heading', { level: 1 }))
    .toBeVisible();

  await connect.screen.unmount();

  vi.spyOn(host, 'can').mockReturnValue(false);

  const { screen } = await renderWithRouter(Root, { path: '/connect' });

  await expect.element(screen.container).toBeEmptyDOMElement();
});
