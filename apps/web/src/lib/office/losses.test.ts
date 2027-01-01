import { officeFile, wordFile } from '@lab/office/test-files';
import { expect, test } from 'vitest';

import { hasFixedRows, losses } from './losses';

function pages(type: string, parts: Record<string, string>) {
  return officeFile(
    '<foo/>',
    Object.fromEntries(
      Object.entries(parts).map(([path, xml]) => [path, { type, xml }])
    )
  );
}

test('content that a save left out of a Word file is named', async () => {
  const before = wordFile(
    '<w:p><w:moveFrom/><w:fldSimple/></w:p><w:altChunk/>'
  );

  const after = wordFile('<w:p><w:fldSimple/><w:sdt/></w:p>');

  expect(await losses('docx', before, after)).toEqual([
    'a tracked move',
    'embedded content',
  ]);
});

test('only sheets and slides that are still there are compared', async () => {
  const before = pages('slide', {
    'bar.xml': '<p:pic/><p:timing/>',
    'baz.xml': '<p:pic/>',
  });

  const after = pages('slide', { 'bar.xml': '<p:pic/>' });

  expect(await losses('pptx', before, after)).toEqual(['an animation']);
});

test('rows stay fixed in a workbook with a table or sparklines', async () => {
  const fixed = await Promise.all(
    ['<x:tablePart/>', '<x14:sparkline/>', '<drawing/>'].map(async (xml) =>
      hasFixedRows(pages('worksheet', { 'bar.xml': xml }))
    )
  );

  expect(fixed).toEqual([true, true, false]);
});
