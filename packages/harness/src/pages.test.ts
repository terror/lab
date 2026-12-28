import { expect, test } from 'bun:test';

import { pages } from './pages';

const stored = [{ items: ['foo', 'bar'], next: { at: 1 } }, { items: ['baz'] }];

function reader() {
  const read: unknown[] = [];

  return {
    read,
    scan: pages(async (cursor) => {
      read.push(cursor);

      return stored[cursor ? 1 : 0] ?? { items: [] };
    }),
  };
}

test('every page is read in turn', async () => {
  const { read, scan } = reader();

  expect([(await Array.fromAsync(scan)).flat(), read]).toEqual([
    ['foo', 'bar', 'baz'],
    [undefined, { at: 1 }],
  ]);
});

test('no page is read after the one that has the answer', async () => {
  const { read, scan } = reader();

  for await (const items of scan) {
    if (items.includes('bar')) {
      break;
    }
  }

  expect(read).toEqual([undefined]);
});
