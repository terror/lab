import { expect, setSystemTime, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, raw } from '../../test/client';

test('users who repeat an action too often are asked to wait', async () => {
  setSystemTime(new Date('2030-01-01T12:00:00Z'));

  const headers = await signIn();

  const post = () => raw(headers, '/connectors', 'POST', {});

  const statuses = new Array<number>();

  for (let attempt = 0; attempt < 10; attempt += 1) {
    statuses.push((await post()).status);
  }

  const refusal = async () => {
    const response = await post();

    return {
      body: await response.json(),
      retry: response.headers.get('retry-after'),
      status: response.status,
    };
  };

  const first = await refusal();

  setSystemTime(new Date('2030-01-01T12:00:59.500Z'));

  expect({
    first,
    last: await refusal(),
    statuses: new Set(statuses),
  }).toEqual({
    first: {
      body: { error: 'You’re doing that too often. Try again in 60 seconds.' },
      retry: '60',
      status: 429,
    },
    last: {
      body: { error: 'You’re doing that too often. Try again in 1 second.' },
      retry: '1',
      status: 429,
    },
    statuses: new Set([400]),
  });
});

test('computer requests are limited for each user', async () => {
  const headers = await signIn();

  const statuses = new Array<number>();

  for (let attempt = 0; attempt < 31; attempt += 1) {
    statuses.push((await call(headers, 'GET', '/computer/cloud')).status);
  }

  expect(statuses).toEqual([...Array.from({ length: 30 }, () => 200), 429]);
});
