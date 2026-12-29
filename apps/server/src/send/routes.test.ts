import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, entries, settle } from '../../test/client';
import { person } from '../../test/people';
import { conversationOwner } from '../core/records';
import { env } from '../env';

const refused = {
  body: { error: 'This key doesn’t work. Create a new one in Lab’s settings.' },
  status: 401,
};

async function newKey(headers: Headers) {
  const { body } = await call(headers, 'POST', '/send/key');

  return new Headers({ authorization: `Bearer ${body.secret}` });
}

function send(key: Headers, content = 'foo') {
  return call(key, 'POST', '/send', { content });
}

test('text sent with a key starts a chat of its owner’s', async () => {
  const { headers, id: ownerId } = await person();

  const before = await call(headers, 'GET', '/send/key');

  const created = await call(headers, 'POST', '/send/key');

  const unused = await call(headers, 'GET', '/send/key');

  const { body, status } = await send(
    new Headers({ authorization: `Bearer ${created.body.secret}` })
  );

  await settle(body.id);

  const used = await call(headers, 'GET', '/send/key');

  const [first] = await entries(headers, body.id);

  expect({
    before: before.body,
    created,
    data: first?.data,
    owner: await conversationOwner(body.id),
    status,
    unused: unused.body,
    used: used.body,
  }).toEqual({
    before: { key: null },
    created: {
      body: {
        key: { createdAt: expect.any(String), usedAt: null },
        secret: expect.stringMatching(/^lab_[\w-]{43}$/),
      },
      status: 201,
    },
    data: { files: [], text: 'foo' },
    owner: ownerId,
    status: 201,
    unused: { key: created.body.key },
    used: { key: { ...created.body.key, usedAt: expect.any(String) } },
  });
});

test('wrong, replaced and removed keys are refused', async () => {
  const headers = await signIn();

  const replaced = await newKey(headers);

  const removed = await newKey(headers);

  await call(headers, 'DELETE', '/send/key');

  const erased = await signIn();

  const orphaned = await newKey(erased);

  await call(erased, 'DELETE', '/profile');

  expect(
    await Promise.all(
      [
        new Headers(),
        new Headers({ authorization: 'Bearer foo' }),
        headers,
        replaced,
        removed,
        orphaned,
      ].map((key) => send(key))
    )
  ).toEqual(Array.from({ length: 6 }, () => refused));
});

test('a key does nothing but send', async () => {
  const key = await newKey(await signIn());

  const requests = [
    ['GET', '/conversations'],
    ['POST', '/conversations'],
    ['GET', '/send/key'],
    ['POST', '/send/key'],
    ['DELETE', '/send/key'],
    ['GET', '/profile/export'],
    ['POST', '/mcp'],
  ] as const;

  expect(
    await Promise.all(requests.map(([method, path]) => call(key, method, path)))
  ).toEqual(
    requests.map(() => ({
      body: { error: 'Sign in to use Lab' },
      status: 401,
    }))
  );
});

test('a key is refused when its owner loses access', async () => {
  const key = await newKey(await signIn());

  env.LAB_ALLOWED_EMAILS = [];

  expect(await send(key)).toEqual({
    body: {
      error: 'This account isn’t invited to Lab. Ask the admin for an invite.',
    },
    status: 403,
  });
});

test('sending needs text and counts toward the message limit', async () => {
  const key = await newKey(await signIn());

  const replies = [];

  for (let count = 0; count < 31; count += 1) {
    replies.push(await send(key, ' '));
  }

  expect(replies).toEqual([
    ...Array.from({ length: 30 }, () => ({
      body: { error: 'Send some text or a link' },
      status: 400,
    })),
    {
      body: {
        error: expect.stringMatching(
          /^You’re doing that too often\. Try again in \d+ seconds\.$/
        ),
      },
      status: 429,
    },
  ]);
});
