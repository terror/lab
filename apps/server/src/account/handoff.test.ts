import { schema } from '@lab/db';
import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';

import { signIn } from '../../test/auth';
import app from '../app';
import { db } from '../core/db';
import { env } from '../env';
import { accessTurn } from './access';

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

async function offer(headers: Headers) {
  const response = await post('offer', { challenge }, headers);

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

test('a sign-in can’t be handed over once the session that offered it ends', async () => {
  const headers = await signIn();

  const token = await offer(headers);

  await app.request('/api/auth/sign-out', {
    headers: { ...Object.fromEntries(headers), origin: env.LAB_ORIGIN },
    method: 'POST',
  });

  const response = await post('accept', { token, verifier });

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

test('handing over a sign-in waits for a change to its person’s access', async () => {
  const address = 'handoff@foo.com';

  const token = await offer(
    await signIn({ email: address, emailVerified: true })
  );

  const { accepting } = await accessTurn(address, async () => {
    const pending = post('accept', { token, verifier });

    await Bun.sleep(100);

    const [user] = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, address));

    await db
      .delete(schema.session)
      .where(eq(schema.session.userId, user?.id ?? ''));

    return { accepting: pending };
  });

  expect((await accepting).status).toBe(400);
});

test('the Mac app can read every code', async () => {
  const headers = await signIn();

  const tokens = await Promise.all(
    Array.from({ length: 10 }, () => offer(headers))
  );

  expect(tokens.filter((token) => !/^[a-z0-9]{32}$/i.test(token))).toEqual([]);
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
