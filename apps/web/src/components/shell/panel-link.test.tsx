import { tellPanel } from '@/lib/extension/panel';
import { renderWithRouter } from '@/test/helpers';
import { expect, test, vi } from 'vitest';

import { PanelLink } from './panel-link';

vi.mock('@/lib/extension/panel', () => ({ tellPanel: vi.fn() }));

test('the panel hears where Lab is and how it looks', async () => {
  await renderWithRouter(PanelLink);

  document.documentElement.classList.add('dark');

  await expect
    .poll(() => vi.mocked(tellPanel).mock.calls)
    .toEqual([[{ dark: false, path: '/' }], [{ dark: true, path: '/' }]]);
});
