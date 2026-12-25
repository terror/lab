import { lockedPdf, scannedPdf, wordFile } from '@/test/files';
import { stubFetch } from '@/test/helpers';
import { documentTypes } from '@lab/server/schemas';
import { expect, test, vi } from 'vitest';

import { readAttachment, readLibraryItem, textLimit } from './attachments';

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

test('a long file name is shortened to fit, keeping its extension', async () => {
  expect(
    await readAttachment(
      new File(['bar'], `${'f'.repeat(210)}.txt`),
      textLimit(undefined)
    )
  ).toEqual([{ name: `${'f'.repeat(196)}.txt`, text: 'bar', type: 'file' }]);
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

const paragraph = '<w:p><w:r><w:t>foo</w:t></w:r></w:p>';

test('the original of a Word file is uploaded with its text', async () => {
  const uploads = new Array<unknown>();

  stubFetch((_, init) => {
    const document =
      init?.body instanceof FormData ? init.body.get('document') : undefined;

    if (document instanceof File) {
      uploads.push([document.name, document.type, document.size]);
    }

    return Response.json({ id: 'bar' }, { status: 201 });
  });

  const content = await wordFile(paragraph);

  expect(
    await readAttachment(new File([content], 'foo.docx'), textLimit(undefined))
  ).toEqual([{ name: 'foo.docx', text: 'foo', type: 'file', uploadId: 'bar' }]);

  expect(uploads).toEqual([['foo.docx', documentTypes.docx, content.size]]);
});

test('spreadsheets saved as text stay text', async () => {
  expect(
    await readAttachment(
      new File(['foo'], 'foo.csv', { type: 'application/vnd.ms-excel' }),
      textLimit(undefined)
    )
  ).toEqual([{ name: 'foo.csv', text: 'foo', type: 'file' }]);
});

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

async function refused(
  name: string,
  content: BlobPart[],
  expected: string,
  chars = 100
) {
  await expect(
    readAttachment(new File(content, name), { chars, model: 'bar' })
  ).rejects.toThrow(new Error(expected));
}

test('files that can’t be attached say why', async () => {
  const old = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

  const encrypted = Uint16Array.from('EncryptedPackage', (letter) =>
    letter.charCodeAt(0)
  );

  await refused(
    'foo.doc',
    [old],
    'Couldn’t attach foo.doc because it’s an old Word file. Save it as .docx and try again.'
  );
  await refused(
    'foo.xls',
    [old],
    'Couldn’t attach foo.xls because it’s an old Excel file. Save it as .xlsx and try again.'
  );
  await refused(
    'foo.xlsx',
    [old, encrypted],
    'Couldn’t attach foo.xlsx because it has a password. Remove the password and try again.'
  );
  await refused(
    'foo.docx',
    ['bar'],
    'Couldn’t read foo.docx. Open it in Word, save it as .docx and try again.'
  );
  await refused(
    'foo.docx',
    [await wordFile('<w:p/>')],
    'Couldn’t read any text in foo.docx. Try a file with text in it.'
  );
  await refused(
    'foo.docx',
    [await wordFile(paragraph)],
    'Couldn’t attach foo.docx because it has too much text for bar. Try a shorter file.',
    2
  );
  await refused(
    'foo.docx',
    [await wordFile(' '.repeat(200_000_000))],
    'Couldn’t attach foo.docx because it’s too large. Try a smaller file.'
  );
  await refused(
    'foo.pdf',
    [lockedPdf()],
    'Couldn’t attach foo.pdf because it has a password. Remove the password and try again.'
  );
  await refused(
    'foo.pdf',
    ['bar'],
    'Couldn’t read foo.pdf. Save a new copy as a PDF and try again.'
  );
  await refused(
    'foo.pdf',
    [scannedPdf(9)],
    'Couldn’t attach foo.pdf because each of its 9 scanned pages counts as a file, and you can attach up to 8 files. Try fewer pages.'
  );
});

const libraryItem = {
  conversation: { id: 1, title: null },
  createdAt: '',
  id: 1,
  kind: 'file' as const,
  mimeType: 'text/plain',
  name: 'foo',
  preview: null,
  size: 3,
  upload: { id: 'bar', mimeType: documentTypes.docx, thumbnail: false },
};

test('a library file that can’t be reached says so', async () => {
  stubFetch(() => Promise.reject(new TypeError('foo')));

  await expect(
    readLibraryItem(libraryItem, textLimit(undefined))
  ).rejects.toThrow(new Error('Couldn’t load foo. Try again.'));
});

test('a library file saved without its text is read from the original', async () => {
  const content = await wordFile(paragraph);

  stubFetch(({ pathname }) => {
    switch (pathname) {
      case '/api/library/1':
        return new Response('');
      case '/api/library/1/original':
        return new Response(content);
      default:
        return Response.json({ id: 'baz' }, { status: 201 });
    }
  });

  expect(await readLibraryItem(libraryItem, textLimit(undefined))).toEqual([
    { libraryId: 1, name: 'foo', text: 'foo', type: 'file', uploadId: 'baz' },
  ]);
});
