import { wordFile } from '@/test/files';
import { expect, test } from 'vitest';

import { losses } from './losses';

test('content that a save left out is named', async () => {
  const before = await wordFile(
    '<w:p><w:moveFrom/><w:fldSimple/></w:p><w:altChunk/>'
  );

  const after = await wordFile('<w:p><w:fldSimple/><w:sdt/></w:p>');

  expect(await losses(before, after)).toEqual([
    'a tracked move',
    'embedded content',
  ]);
});
