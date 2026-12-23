import { expect, test, vi } from 'vitest';

import { readAttachment, textLimit } from './attachments';

function limit(contextWindow: number) {
  return textLimit({ contextWindow, name: 'foo' });
}

test('attachment text is limited by the model context window', () => {
  expect([
    textLimit(undefined),
    limit(272_000),
    limit(1_000_000),
    limit(2_000_000),
  ]).toEqual([
    { chars: 200_000, model: 'this model' },
    { chars: 544_000, model: 'foo' },
    { chars: 2_000_000, model: 'foo' },
    { chars: 4_000_000, model: 'foo' },
  ]);
});

test('photos stay small in browsers that can’t make webp', async () => {
  const canvas = new OffscreenCanvas(2001, 1);

  canvas.getContext('2d');

  const photo = await canvas.convertToBlob();

  const convert = vi
    .spyOn(OffscreenCanvas.prototype, 'convertToBlob')
    .mockImplementation(async (options) =>
      options?.type === 'image/jpeg'
        ? new Blob(['foo'], { type: 'image/jpeg' })
        : new Blob([new Uint8Array(4_000_001)], { type: 'image/png' })
    );

  try {
    expect(
      await readAttachment(
        new File([photo], 'foo.png', { type: 'image/png' }),
        textLimit(undefined)
      )
    ).toEqual({
      data: btoa('foo'),
      mimeType: 'image/jpeg',
      name: 'foo.png',
      type: 'image',
    });
  } finally {
    convert.mockRestore();
  }
});
