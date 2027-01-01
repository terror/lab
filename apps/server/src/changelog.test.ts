import { expect, test } from 'bun:test';

import { signIn } from '../test/auth';
import { call } from '../test/client';
import { changelog } from './docs/tools';

test('the running version is reported', async () => {
  expect(await call(new Headers(), 'GET', '/version')).toEqual({
    body: { version: 'development' },
    status: 200,
  });
});

function days(...dates: (string | undefined)[]) {
  return {
    body: changelog.filter(({ date }) => dates.includes(date)),
    status: 200,
  };
}

test('changes are listed from a day on, or for the newest day alone', async () => {
  const headers = await signIn();

  const [newest, before] = [...new Set(changelog.map(({ date }) => date))];

  expect(await call(headers, 'GET', '/changelog')).toEqual(days(newest));

  expect(await call(headers, 'GET', `/changelog?since=${before}`)).toEqual(
    days(newest, before)
  );
});

test('the changelog needs a signed-in person and a real day', async () => {
  expect([
    await call(new Headers(), 'GET', '/changelog'),
    await call(await signIn(), 'GET', '/changelog?since=2026-02-30'),
  ]).toEqual([
    { body: { error: 'Sign in to use Lab' }, status: 401 },
    { body: { error: 'Invalid ISO date' }, status: 400 },
  ]);
});
