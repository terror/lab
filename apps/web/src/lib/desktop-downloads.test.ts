import { expect, test, vi } from 'vitest';

import { installDesktopDownloads } from './desktop-downloads';
import { notify, notifyError } from './feel/notify';

vi.mock('./feel/notify', () => ({ notify: vi.fn(), notifyError: vi.fn() }));

function finish(outcome: string) {
  window.dispatchEvent(new CustomEvent('lab:download', { detail: outcome }));
}

test('downloads in the desktop app say how they went', () => {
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
