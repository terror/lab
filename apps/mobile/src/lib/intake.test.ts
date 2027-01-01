import type { AttachedFile } from '@lab/protocol/schemas';
import { expect, test } from 'bun:test';

import { takeIn } from './intake';

const file = (name: string): AttachedFile => ({ name, text: '', type: 'file' });

const read = (name: string, pages = 1) => ({
  status: 'fulfilled' as const,
  value: { files: Array.from({ length: pages }, () => file(name)), name },
});

const failed = { reason: new Error('foo'), status: 'rejected' as const };

const names = (...given: Parameters<typeof takeIn>) => {
  const { files, problem } = takeIn(...given);

  return [files.map(({ name }) => name), problem];
};

test('files that fit are attached, and the first problem is told', () => {
  expect([
    names([read('foo'), read('bar')], 2),
    names([read('foo'), failed, read('bar')], 2),
    names([read('foo'), read('bar')], 1),
    names([read('foo', 2), read('bar')], 1),
  ]).toEqual([
    [['foo', 'bar'], undefined],
    [['foo', 'bar'], 'foo'],
    [['foo'], 'You can attach up to 8 files.'],
    [
      ['bar'],
      'Couldn’t attach foo because each of its 2 scanned pages counts as a file, and you can attach up to 8 files. Try fewer pages.',
    ],
  ]);
});
