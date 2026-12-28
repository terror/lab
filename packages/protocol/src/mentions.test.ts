import { expect, test } from 'bun:test';

import { asksLab } from './mentions';

test('only a message that names Lab itself asks Lab', () => {
  const asks = ['@Lab foo', 'foo, @lab?', 'foo\n@LAB.', '> bar\n\n@Lab foo'];

  const talks = [
    'foo',
    'Lab foo',
    'foo@lab.com',
    '@lab.com',
    '@labels',
    '@lab-foo',
    '> @Lab bar\n\nfoo',
  ];

  expect([asks.filter(asksLab), talks.filter(asksLab)]).toEqual([asks, []]);
});
