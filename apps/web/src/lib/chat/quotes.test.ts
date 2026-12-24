import { expect, test } from 'vitest';

import { splitQuotes, withQuotes } from './quotes';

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
