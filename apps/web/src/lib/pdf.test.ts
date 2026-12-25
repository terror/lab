import { chinesePdf, scannedPdf, textPdf } from '@/test/files';
import { expect, test } from 'vitest';

import { readPdf } from './pdf';

test('text and a first-page thumbnail are read from a PDF', async () => {
  const { text, thumbnail } = await readPdf(textPdf(['foo', 'bar']), 1);

  expect({ text, thumbnail: thumbnail?.type }).toEqual({
    text: 'foo\nbar',
    thumbnail: 'image/png',
  });
});

test('text in a Chinese font is read from a PDF', async () => {
  const { text } = await readPdf(chinesePdf('foo'), 0);

  expect(text).toBe('foo');
});

test('pages without text are turned into pictures', async () => {
  const { images, pages, text } = await readPdf(scannedPdf(2), 2);

  const pictures = await Promise.all(
    images.map(async (image) => {
      const { height, width } = await createImageBitmap(image);

      return { height, type: image.type, width };
    })
  );

  const page = { height: 2000, type: 'image/jpeg', width: 1000 };

  expect({ pages, pictures, text }).toEqual({
    pages: 2,
    pictures: [page, page],
    text: '',
  });

  const context = new OffscreenCanvas(1, 1).getContext('2d');

  context?.drawImage(await createImageBitmap(images[0] ?? new Blob()), 0, 0);

  expect([...(context?.getImageData(0, 0, 1, 1).data ?? [])]).toEqual([
    0, 0, 0, 255,
  ]);
});
