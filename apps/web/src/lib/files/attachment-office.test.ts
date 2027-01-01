import { readAttachment } from '@/lib/data/attachments';
import { wordFile } from '@/test/files';
import { stubFetch } from '@/test/helpers';
import { textLimit } from '@lab/protocol/attachments';
import { documentTypes } from '@lab/protocol/schemas';
import { expect, test } from 'vitest';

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

  const content = wordFile('<w:p><w:r><w:t>foo</w:t></w:r></w:p>');

  expect(
    await readAttachment(new File([content], 'foo.docx'), textLimit(undefined))
  ).toEqual([{ name: 'foo.docx', text: 'foo', type: 'file', uploadId: 'bar' }]);

  expect(uploads).toEqual([['foo.docx', documentTypes.docx, content.size]]);
});
