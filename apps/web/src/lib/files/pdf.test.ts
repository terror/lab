import { chinesePdf, scannedPdf, textPdf } from '@/test/files';
import { expect, test } from 'vitest';

import { type ReadProgress, readPdf } from './pdf';

test('text and a first-page thumbnail are read from a PDF', async () => {
  const { text, thumbnail } = await readPdf(textPdf(['foo', 'bar']), 1);

  expect({ text, thumbnail: thumbnail?.type }).toEqual({
    text: 'foo\nbar',
    thumbnail: 'image/png',
  });
});

async function readLong(limit: number) {
  const progress: ReadProgress[] = [];

  const { text } = await readPdf(textPdf(['foo'], 33), 0, limit, (next) =>
    progress.push(next)
  );

  return { progress, text };
}

test('a long PDF is read a few pages at a time until it has too much text', async () => {
  const first = { done: 32, total: 33 };

  expect([await readLong(1_000), await readLong(3)]).toEqual([
    {
      progress: [first, { done: 33, total: 33 }],
      text: Array.from({ length: 33 }, () => 'foo').join('\n\n'),
    },
    {
      progress: [first],
      text: Array.from({ length: 32 }, () => 'foo').join('\n\n'),
    },
  ]);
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
