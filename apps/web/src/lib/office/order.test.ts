import { wordDocument } from '@/test/word';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test } from 'vitest';

import { inOrder } from './order';

const path = 'word/document.xml';

async function unzip(file: Blob) {
  return unzipSync(new Uint8Array(await file.arrayBuffer()));
}

function settings(xml: string) {
  return `<w:document>${xml}</w:document>`;
}

test('paragraph settings are saved in the order Word expects', async () => {
  const files = await unzip(wordDocument);

  const file = new Blob([
    zipSync({
      ...files,
      [path]: strToU8(
        settings('<w:contextualSpacing/><w:spacing w:after="1"/><w:ind/>')
      ),
    }),
  ]);

  const { [path]: main, ...others } = await unzip(await inOrder(file));

  expect(main && strFromU8(main)).toBe(
    settings('<w:spacing w:after="1"/><w:ind/><w:contextualSpacing/>')
  );

  expect({ ...others, [path]: files[path] }).toEqual(files);

  expect(await inOrder(wordDocument)).toBe(wordDocument);
});
