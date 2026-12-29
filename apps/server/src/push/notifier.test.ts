import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { expect, setSystemTime, spyOn, test } from 'bun:test';
import { createECDH, randomBytes } from 'node:crypto';

import { signIn } from '../../test/auth';
import { call, chat, create } from '../../test/client';
import { script } from '../../test/models';
import * as unread from '../chats/unread';
import { db } from '../core/db';
import { env } from '../env';
import { models } from '../models/models';
import { notify } from './notifier';
import * as push from './send';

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

function pushes(answer: () => number) {
  const sent: unknown[] = [];

  const { preconnect } = fetch;

  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      (input: string | Request | URL) => {
        sent.push(input);

        return Promise.resolve(new Response(null, { status: answer() }));
      },
      { preconnect }
    )
  );

  return sent;
}

test('subscribed devices hear once about chats that stay unread', async () => {
  Object.assign(env, { LAB_ORIGIN: 'https://foo.com' });

  const headers = await signIn();

  await create(headers);

  await call(headers, 'PUT', '/push', subscription());

  await notify();

  let status = 201;

  const sent = pushes(() => status);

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

test('an alert that could not be sent is sent again', async () => {
  Object.assign(env, { LAB_ORIGIN: 'https://foo.com' });

  spyOn(console, 'error').mockImplementation(() => undefined);

  const headers = await signIn();

  await call(headers, 'PUT', '/push', subscription());

  await notify();

  const statuses = [500, 201];

  const sent = pushes(() => statuses.shift() ?? 201);

  await create(headers);

  await notify();
  await notify();
  await notify();

  expect(sent).toEqual([endpoint]);

  setSystemTime(Date.now() + 5_000);

  await notify();
  await notify();

  expect(sent).toEqual([endpoint, endpoint]);
});

test('a finished chat’s alert is summed up once, even when it is sent again', async () => {
  Object.assign(env, { LAB_ORIGIN: 'https://foo.com' });

  spyOn(console, 'error').mockImplementation(() => undefined);

  const headers = await signIn();

  await call(headers, 'PUT', '/push', subscription());

  await notify();

  const send = spyOn(push, 'sendPush')
    .mockRejectedValueOnce(new Error('foo'))
    .mockResolvedValue(undefined);

  script(fauxAssistantMessage('foo '.repeat(50)));

  await chat(headers, { content: 'foo' });

  const complete = spyOn(models, 'completeSimple').mockResolvedValue(
    fauxAssistantMessage('bar')
  );

  await notify();
  await notify();

  setSystemTime(Date.now() + 5_000);

  await notify();

  expect({
    sent: send.mock.calls.map(([, { badge, body, title }]) => ({
      badge,
      body,
      title,
    })),
    summed: complete.mock.calls.length,
  }).toEqual({
    sent: [
      { badge: 1, body: 'bar', title: 'foo' },
      { badge: 1, body: 'bar', title: 'foo' },
    ],
    summed: 1,
  });
});

test('an alert raised just before a restart is sent after it', async () => {
  Object.assign(env, { LAB_ORIGIN: 'https://foo.com' });

  const headers = await signIn();

  await create(headers);

  await call(headers, 'PUT', '/push', subscription());

  await notify();

  await create(headers);

  const sent = pushes(() => 201);

  const path = './notifier?restarted';

  const restarted: { notify: typeof notify } = await import(path);

  await restarted.notify();
  await restarted.notify();
  await restarted.notify();

  expect(sent).toEqual([endpoint]);
});

test('a device someone else signs in on starts afresh', async () => {
  Object.assign(env, { LAB_ORIGIN: 'https://foo.com' });

  const [foo, bar] = [await signIn(), await signIn()];

  await create(bar);

  await call(foo, 'PUT', '/push', subscription());

  await notify();

  await call(bar, 'PUT', '/push', subscription());

  const sent = pushes(() => 201);

  await notify();
  await notify();

  expect(sent).toEqual([]);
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

test('one person’s error leaves everyone else’s alerts alone', async () => {
  Object.assign(env, { LAB_ORIGIN: 'https://foo.com' });

  const people = await Promise.all(
    ['bar', 'baz'].map(async (name) => {
      const headers = await signIn();

      const { body } = await call(headers, 'GET', '/auth/get-session');

      const at = `https://web.push.apple.com/${name}`;

      await call(headers, 'PUT', '/push', subscription(at));

      return { at, headers, id: body.user.id };
    })
  );

  await notify();

  const { listUnread } = unread;

  const asked: string[] = [];

  spyOn(unread, 'listUnread').mockImplementation(async (user) => {
    asked.push(user.id);

    if (user.id === asked[0]) {
      throw new Error('foo');
    }

    return listUnread(user);
  });

  spyOn(console, 'error').mockImplementation(() => undefined);

  const sent = pushes(() => 201);

  await Promise.all(people.map(({ headers }) => create(headers)));

  await notify();
  await notify();

  expect(sent).toEqual(
    people.filter(({ id }) => id !== asked[0]).map(({ at }) => at)
  );
});
