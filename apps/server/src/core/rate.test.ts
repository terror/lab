import { expect, setSystemTime, test } from 'bun:test';

import { hits, take } from './rate';

test('people who stopped a minute ago are forgotten', () => {
  setSystemTime(new Date('2040-01-01T12:00:00Z'));

  take('asks', 'foo');
  take('asks', 'bar');

  setSystemTime(new Date('2040-01-01T12:00:30Z'));

  take('asks', 'foo');

  setSystemTime(new Date('2040-01-01T12:01:10Z'));

  take('asks', 'baz');

  expect([...hits.keys()]).toEqual(['asks:foo', 'asks:baz']);
});
