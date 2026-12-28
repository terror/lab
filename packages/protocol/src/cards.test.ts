import { expect, test } from 'bun:test';

import { cardText } from './cards';

test('a card reads as its words, a line for each row', () => {
  expect(cardText('foo = Stat("bar", "b\\"az")\nqux = Bar("foo", 1)')).toBe(
    'bar · b"az\nfoo'
  );
});

test('long and unfinished cards are read quickly', () => {
  expect(
    ['\n', '\\"', '"\\'].map((text) => cardText(text.repeat(200_000)))
  ).toEqual(['', '', '']);
});
