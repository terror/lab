import { expect, test } from 'vitest';
import { render } from 'vitest-browser-react';

import { MediaPlayer } from './media-player';

function silence() {
  const view = new DataView(new ArrayBuffer(46));

  const fields: [offset: number, value: number][] = [
    [0, 0x46464952],
    [4, 38],
    [8, 0x45564157],
    [12, 0x20746d66],
    [16, 16],
    [20, 0x00010001],
    [24, 8_000],
    [28, 16_000],
    [32, 0x00100002],
    [36, 0x61746164],
    [40, 2],
  ];

  for (const [offset, value] of fields) {
    view.setUint32(offset, value, true);
  }

  return URL.createObjectURL(new Blob([view], { type: 'audio/wav' }));
}

function player(url: string) {
  return (
    <MediaPlayer
      key={url}
      fallback='bar'
      mimeType='audio/wav'
      name='foo'
      url={url}
    />
  );
}

test('a file the browser can’t play shows something else', async () => {
  const screen = await render(player(silence()));

  const audio = screen.getByLabelText('foo');

  await expect.element(audio).toHaveProperty('readyState', 4);

  await screen.rerender(player('data:audio/wav,baz'));

  await expect.element(screen.getByText('bar')).toBeVisible();
});
