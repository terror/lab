import { notify, notifyError } from '@/lib/feel/notify';
import { expect, test, vi } from 'vitest';

import { installDesktopDownloads } from './downloads';

vi.mock('@/lib/feel/notify', () => ({ notify: vi.fn(), notifyError: vi.fn() }));

function finish(outcome: string) {
  window.dispatchEvent(new CustomEvent('lab:download', { detail: outcome }));
}

test('downloads in the desktop app say how they went', () => {
  vi.stubGlobal('labDesktop', { invoke: vi.fn() });

  const stop = installDesktopDownloads();

  finish('saved');
  finish('failed');

  stop();

  expect({
    failed: vi.mocked(notifyError).mock.calls,
    saved: vi.mocked(notify).mock.calls,
  }).toEqual({
    failed: [['Couldn’t download the file. Try again.']],
    saved: [['Saved to your Downloads folder.']],
  });
});
