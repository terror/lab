import { expect, test } from 'bun:test';

import { decodeText, shortName, textLimit } from './attachments';

function limit(contextWindow: number) {
  return textLimit({ contextWindow, name: 'foo' });
}

test('attachment text is limited by the model context window once the model is known', () => {
  expect([
    textLimit(undefined),
    limit(16_000),
    limit(32_768),
    limit(272_000),
    limit(1_000_000),
    limit(2_000_000),
  ]).toEqual([
    { chars: 4_000_000, model: 'this model' },
    { chars: 0, model: 'foo' },
    { chars: 18_304, model: 'foo' },
    { chars: 544_000, model: 'foo' },
    { chars: 2_000_000, model: 'foo' },
    { chars: 4_000_000, model: 'foo' },
  ]);
});

test('a long name keeps its extension', () => {
  const title = 'a'.repeat(200);

  expect([shortName('foo.txt'), shortName(`${title}.txt`)]).toEqual([
    'foo.txt',
    `${title.slice(4)}.txt`,
  ]);
});

test('only text is read as text', () => {
  expect(
    [[102, 111, 111], [0], [255]].map((bytes) =>
      decodeText(Uint8Array.from(bytes))
    )
  ).toEqual(['foo', undefined, undefined]);
});
