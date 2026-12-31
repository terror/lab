import { officeFile, wordFile } from '@/test/files';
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
  const before = await wordFile(
    '<w:p><w:moveFrom/><w:fldSimple/></w:p><w:altChunk/>'
  );

  const after = await wordFile('<w:p><w:fldSimple/><w:sdt/></w:p>');

  expect(await losses('docx', before, after)).toEqual([
    'a tracked move',
    'embedded content',
  ]);
});

test('only sheets and slides that are still there are compared', async () => {
  const before = await pages('slide', {
    'bar.xml': '<p:pic/><p:timing/>',
    'baz.xml': '<p:pic/>',
  });

  const after = await pages('slide', { 'bar.xml': '<p:pic/>' });

  expect(await losses('pptx', before, after)).toEqual(['an animation']);
});

test('rows stay fixed in a workbook with a table or sparklines', async () => {
  const fixed = await Promise.all(
    ['<x:tablePart/>', '<x14:sparkline/>', '<drawing/>'].map(async (xml) =>
      hasFixedRows(await pages('worksheet', { 'bar.xml': xml }))
    )
  );

  expect(fixed).toEqual([true, true, false]);
});
