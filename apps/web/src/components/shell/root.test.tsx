import { inPanel } from '@/lib/extension/panel';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { Root } from './root';

vi.mock('@/lib/extension/panel', { spy: true });

test('a page that hands out access stays empty in the panel', async () => {
  stubFetch(() => Response.json(null));

  const connect = await renderWithRouter(Root, { path: '/connect' });

  await expect
    .element(connect.screen.getByRole('heading', { level: 1 }))
    .toBeVisible();

  await connect.screen.unmount();

  vi.mocked(inPanel).mockReturnValue(true);

  const { screen } = await renderWithRouter(Root, { path: '/connect' });

  await expect.element(screen.container).toBeEmptyDOMElement();
});
