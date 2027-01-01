import { readAttachment } from '@/lib/data/attachments';
import { textLimit } from '@lab/protocol/attachments';
import { expect, test, vi } from 'vitest';

test('photos stay small in browsers that can’t make webp', async () => {
  const canvas = new OffscreenCanvas(2001, 1);

  canvas.getContext('2d');

  const photo = await canvas.convertToBlob();

  const convert = vi
    .spyOn(OffscreenCanvas.prototype, 'convertToBlob')
    .mockImplementation(async (options) =>
      options?.type === 'image/jpeg'
        ? new Blob(['foo'], { type: 'image/jpeg' })
        : new Blob([new Uint8Array(4)], { type: 'image/png' })
    );

  try {
    expect(
      await readAttachment(
        new File([photo], 'foo.png', { type: 'image/png' }),
        textLimit(undefined)
      )
    ).toEqual([
      {
        data: btoa('foo'),
        mimeType: 'image/jpeg',
        name: 'foo.png',
        type: 'image',
      },
    ]);
  } finally {
    convert.mockRestore();
  }
});
