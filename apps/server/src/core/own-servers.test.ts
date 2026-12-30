import { expect, onTestFinished, test } from 'bun:test';

import { env } from '../env';
import { serverAddress } from './own-servers';

test('localhost means the computer Lab’s container runs on', () => {
  onTestFinished(() => {
    Object.assign(env, { LAB_LOCALHOST: undefined });
  });

  const outside = serverAddress('localhost:1234/v1/', 'bar');

  Object.assign(env, { LAB_LOCALHOST: 'foo' });

  expect({
    inside: [
      'localhost:1234/v1/',
      'http://127.0.0.1:1234',
      'http://[::1]:1234',
      'http://baz:1234',
    ].map((value) => serverAddress(value, 'bar')),
    outside,
  }).toEqual({
    inside: [
      'http://foo:1234/v1',
      'http://foo:1234',
      'http://foo:1234',
      'http://baz:1234',
    ],
    outside: 'http://localhost:1234/v1',
  });
});
