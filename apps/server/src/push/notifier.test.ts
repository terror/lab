import { schema } from '@lab/db';
import { expect, spyOn, test } from 'bun:test';
import { createECDH, randomBytes } from 'node:crypto';

import { signIn } from '../../test/auth';
import { call, create } from '../../test/client';
import { db } from '../core/db';
import { env } from '../env';
import { notify } from './notifier';

const endpoint = 'https://web.push.apple.com/foo';

function subscription(at = endpoint) {
  const pair = createECDH('prime256v1');

  pair.generateKeys();

  return {
    endpoint: at,
    keys: {
      auth: randomBytes(16).toString('base64url'),
      p256dh: pair.getPublicKey('base64url'),
    },
  };
}

function subscriptions() {
  return db.$count(schema.pushSubscription);
}

test('subscribed devices hear once about chats that stay unread', async () => {
  Object.assign(env, { LAB_ORIGIN: 'https://foo.com' });

  const headers = await signIn();

  await create(headers);

  await call(headers, 'PUT', '/push', subscription());

  await notify();

  const sent: unknown[] = [];

  const { preconnect } = fetch;

  let status = 201;

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      (input: string | Request | URL) => {
        sent.push(input);

        return Promise.resolve(new Response(null, { status }));
      },
      { preconnect }
    )
  );

  await notify();

  const seen = await create(headers);

  await notify();

  await call(headers, 'POST', `/conversations/${seen}/read`);

  await notify();

  expect(sent).toEqual([]);

  await create(headers);

  await notify();
  await notify();
  await notify();

  expect(sent).toEqual([endpoint]);

  status = 410;

  await create(headers);

  await notify();
  await notify();

  expect([sent, await subscriptions()]).toEqual([[endpoint, endpoint], 0]);
});

test('signing out forgets the device', async () => {
  const headers = await signIn();

  await call(headers, 'PUT', '/push', subscription());

  const before = await subscriptions();

  await call(headers, 'POST', '/auth/sign-out');

  expect([before, await subscriptions()]).toEqual([1, 0]);
});

test('only push services can be subscribed', async () => {
  const headers = await signIn();

  const statuses = await Promise.all(
    [
      'http://web.push.apple.com/foo',
      'https://127.0.0.1/foo',
      'https://push.apple.com.foo.com/bar',
    ].map(
      async (at) =>
        (await call(headers, 'PUT', '/push', subscription(at))).status
    )
  );

  expect(statuses).toEqual([400, 400, 400]);
});
