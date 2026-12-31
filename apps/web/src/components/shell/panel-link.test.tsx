import { useDroppedFiles } from '@/components/composer/composer-drop';
import { refreshSession } from '@/lib/data/auth';
import { onPanelFiles, tellPanel } from '@/lib/extension/panel';
import { renderWithRouter, stubFetch } from '@/test/helpers';
import { useRouterState } from '@tanstack/react-router';
import { beforeEach, expect, test, vi } from 'vitest';

import { PanelLink } from './panel-link';

vi.mock('@/lib/extension/panel', () => ({
  onPanelFiles: vi.fn(() => () => undefined),
  tellPanel: vi.fn(),
}));

const received = vi.fn();

function Box() {
  useDroppedFiles(received);

  return null;
}

function App() {
  const home = useRouterState({
    select: ({ location }) => location.pathname === '/',
  });

  return (
    <>
      <PanelLink />
      {home && <Box />}
    </>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

const told = () => vi.mocked(tellPanel).mock.lastCall;

test('the panel hears where Lab is and how it looks', async () => {
  stubFetch(() =>
    Response.json({ session: { id: 'foo' }, user: { id: 'bar' } })
  );

  refreshSession();

  await renderWithRouter(PanelLink);

  await expect.poll(told).toEqual([{ dark: false, path: '/', signedIn: true }]);

  document.documentElement.classList.add('dark');

  await expect.poll(told).toEqual([{ dark: true, path: '/', signedIn: true }]);

  document.documentElement.classList.remove('dark');
});

test('files from the panel go to the message box, on a new chat if none is open', async () => {
  await renderWithRouter(App, { path: '/settings' });

  const file = new File(['foo'], 'bar.md');

  const source = 'https://foo.example';

  vi.mocked(onPanelFiles).mock.lastCall?.[0]({ files: [file], source });

  await expect
    .poll(() => received.mock.calls, { timeout: 5000 })
    .toEqual([[[file], source]]);

  vi.mocked(onPanelFiles).mock.lastCall?.[0]({ files: [file], source });

  expect(received.mock.calls).toEqual([
    [[file], source],
    [[file], source],
  ]);
});
