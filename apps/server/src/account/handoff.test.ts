import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';

import { signIn } from '../../test/auth';
import app from '../app';
import { env } from '../env';

const verifier = 'a'.repeat(43);

const challenge = createHash('sha256').update(verifier).digest('base64url');

function post(path: string, body: unknown, headers = new Headers()) {
  return app.request(`/api/auth/handoff/${path}`, {
    body: JSON.stringify(body),
    headers: {
      ...Object.fromEntries(headers),
      'content-type': 'application/json',
      origin: env.LAB_ORIGIN,
    },
    method: 'POST',
  });
}

async function offer(headers: Headers, share = false) {
  const response = await post('offer', { challenge, share }, headers);

  const { token } = (await response.json()) as { token: string };

  return token;
}

async function email(headers: Headers) {
  const response = await app.request('/api/auth/get-session', { headers });

  const session = (await response.json()) as { user: { email: string } } | null;

  return session?.user.email;
}

test('a sign-in handed to the app works once, in a session of its own', async () => {
  const headers = await signIn();

  const token = await offer(headers);

  const accepted = await post('accept', { token, verifier });

  const cookie = accepted.headers.get('set-cookie')?.split(';')[0] ?? '';

  await app.request('/api/auth/sign-out', {
    headers: { ...Object.fromEntries(headers), origin: env.LAB_ORIGIN },
    method: 'POST',
  });

  const again = await post('accept', { token, verifier });

  expect({
    again: again.status,
    app: await email(new Headers({ cookie })),
    browser: await email(headers),
    status: accepted.status,
  }).toEqual({
    again: 400,
    app: expect.stringContaining('@'),
    browser: undefined,
    status: 200,
  });
});

test('a shared sign-in ends with the session it came from', async () => {
  const headers = await signIn();

  const accepted = await post('accept', {
    token: await offer(headers, true),
    verifier,
  });

  const cookie = accepted.headers.get('set-cookie')?.split(';')[0] ?? '';

  const before = await email(new Headers({ cookie }));

  const late = await offer(headers, true);

  await app.request('/api/auth/sign-out', {
    headers: { ...Object.fromEntries(headers), origin: env.LAB_ORIGIN },
    method: 'POST',
  });

  expect({
    after: await email(new Headers({ cookie })),
    before,
    late: (await post('accept', { token: late, verifier })).status,
  }).toEqual({
    after: undefined,
    before: expect.stringContaining('@'),
    late: 400,
  });
});

test('only the window that asked can use the sign-in', async () => {
  const token = await offer(await signIn());

  const response = await post('accept', { token, verifier: 'b'.repeat(43) });

  expect({
    body: await response.json(),
    cookie: response.headers.get('set-cookie'),
    status: response.status,
  }).toEqual({
    body: expect.objectContaining({
      message: 'This sign-in expired. Try again.',
    }),
    cookie: null,
    status: 400,
  });
});

test('handing over a sign-in needs one to hand over', async () => {
  expect((await post('offer', { challenge })).status).toBe(401);
});
