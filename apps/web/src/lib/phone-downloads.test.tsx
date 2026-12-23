import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';

import { installPhoneDownloads } from './phone-downloads';

test('downloads open the share sheet in the phone app', async () => {
  const shared = new Array<unknown>();

  const share = vi.fn(async ({ files }: ShareData) => {
    for (const file of files ?? []) {
      shared.push({ name: file.name, type: file.type });
    }
  });

  vi.stubGlobal('navigator', { share });

  const stop = installPhoneDownloads();

  const screen = await render(
    <>
      <a download='foo.txt' href='data:text/plain,'>
        bar
      </a>
      <a download='foo' href='data:image/png,'>
        baz
      </a>
    </>
  );

  await screen.getByText('bar').click();
  await screen.getByText('baz').click();

  await expect
    .poll(() => shared)
    .toEqual([
      { name: 'foo.txt', type: 'text/plain' },
      { name: 'foo.png', type: 'image/png' },
    ]);

  stop();
  vi.unstubAllGlobals();
});
