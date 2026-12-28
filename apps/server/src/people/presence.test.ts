import { afterEach, expect, setSystemTime, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call } from '../../test/client';

afterEach(() => {
  setSystemTime();
});

test('people are online while they use Lab, away while it’s only open, and offline after', async () => {
  const [me, other] = await Promise.all([signIn(), signIn()]);

  const session = await call(other, 'GET', '/auth/get-session');

  const start = Date.now();

  const sign = async (headers: Headers, active: boolean, seconds: number) => {
    setSystemTime(start + seconds * 1000);

    const { body } = await call(headers, 'POST', '/presence', { active });

    return body.people[session.body.user.id];
  };

  expect([
    await sign(me, true, 0),
    await sign(other, true, 0),
    await sign(other, false, 60),
    await sign(me, true, 120),
    await sign(me, true, 180),
  ]).toEqual([undefined, 'online', 'online', 'away', undefined]);
});
