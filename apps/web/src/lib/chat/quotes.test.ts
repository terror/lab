import { expect, test } from 'vitest';

import { partQuote, quotePreview, splitQuotes, withQuotes } from './quotes';

test('quotes go ahead of the message and come back out of it', () => {
  const message = { quotes: ['foo\n\n> bar', 'baz'], text: 'bob' };

  const content = withQuotes(message.quotes, message.text);

  expect({ content, split: splitQuotes(content) }).toEqual({
    content: '> foo\n> \n> > bar\n\n> baz\n\nbob',
    split: message,
  });
});

test('text that only looks like a quote stays in the message', () => {
  expect(['>_<', '>', 'foo\n> bar'].map(splitQuotes)).toEqual([
    { quotes: [], text: '>_<' },
    { quotes: [], text: '>' },
    { quotes: [], text: 'foo\n> bar' },
  ]);
});

test('a quote is previewed without its formatting or blank lines', () => {
  expect(
    ['# foo\n\n**bar** [baz](https://foo.com)\n```ts\nbob\n```', '***'].map(
      quotePreview
    )
  ).toEqual(['foo\nbar baz\nbob', '***']);
});

test('a quoted part of an app is previewed without its code', () => {
  const quote = partQuote('foo', { html: '<b>', label: '“bar”', path: 'baz' });

  expect([quote, quotePreview(quote)]).toEqual([
    'Part of the app “foo”: “bar”\n```html\n<!-- baz -->\n<b>\n```',
    'Part of the app “foo”: “bar”',
  ]);
});
