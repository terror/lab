import { expect, test } from 'vitest';

import { withMaths } from './maths';

test('formulas are found however they are written, and prices and code are left alone', () => {
  expect(
    [
      'foo $x$ bar',
      'foo \\(x\\) bar',
      'foo $$x$$ bar',
      'foo \\[x\\] bar',
      'foo\n$$x$$\nbar',
      '  \\[\n  x\n  \\]',
      '$5 and $10',
      '\\$5 or 6$',
      '`$x$`',
      '```\n$x$\n```',
    ].map((markdown) => withMaths(markdown, '$$'))
  ).toEqual([
    'foo $$x$$ bar',
    'foo $$x$$ bar',
    'foo $$x$$ bar',
    'foo $$x$$ bar',
    'foo\n$$\nx\n$$\nbar',
    '  $$\n  x\n  $$',
    '$5 and $10',
    '\\$5 or 6$',
    '`$x$`',
    '```\n$x$\n```',
  ]);
});
