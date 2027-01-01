import { readAttachment } from '@/lib/data/attachments';
import { scannedPdf } from '@/test/files';
import { textLimit } from '@lab/protocol/attachments';
import { expect, test } from 'vitest';

test('each page of a scanned pdf is attached as an image', async () => {
  const attachments = await readAttachment(
    new File([scannedPdf(2)], 'foo.pdf'),
    textLimit(undefined)
  );

  expect(attachments.map(({ name, type }) => [name, type])).toEqual([
    ['foo page 1.jpg', 'image'],
    ['foo page 2.jpg', 'image'],
  ]);
});
