import { expect, test } from 'bun:test';

import { closestText } from './closest';

test('the text most like what was wanted is found, unless nothing is alike', () => {
  const content = 'foo(1);\n  bar(baz, 2);\n  qux(3);\ncorge';

  expect([
    closestText(content, 'bar(baz, 4);\nqux(3);'),
    closestText(content, 'grault garply'),
    closestText('foo '.repeat(1000), 'foo'),
  ]).toEqual(['  bar(baz, 2);\n  qux(3);', undefined, undefined]);
});
