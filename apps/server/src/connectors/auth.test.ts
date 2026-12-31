import { schema } from '@lab/db';
import { afterEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { clearConnectors, track } from '../../test/connectors';
import { serve, serveProtectedMcp } from '../../test/mcp';
import { sealSecret } from '../core/credentials';
import { db } from '../core/db';
import {
  checkState,
  connectorAuth,
  connectorFetch,
  connectorKey,
  renewalAuth,
} from './auth';

afterEach(clearConnectors);

async function added() {
  const { url } = track(serveProtectedMcp());

  const { body } = await call(await signInAdmin(), 'POST', '/connectors', {
    name: 'Foo',
    url,
  });

  const [row] = await db
    .select()
    .from(schema.connector)
    .where(eq(schema.connector.id, body.connectors[0].id));

  return row!;
}

function tokens(name: string) {
  return { access_token: name, refresh_token: name, token_type: 'Bearer' };
}

test('a refused renewal forgets only the sign-in it used', async () => {
  const row = await added();

  const provider = renewalAuth(row);

  const fetch = await connectorFetch(row);

  await provider.saveTokens(tokens('foo'));

  await fetch(new URL('/token', row.url), {
    body: new URLSearchParams({ refresh_token: 'foo' }),
    method: 'POST',
  });

  await provider.saveTokens(tokens('bar'));
  await provider.invalidateCredentials?.('tokens');

  const newer = await provider.tokens();

  await provider.saveTokens(tokens('foo'));
  await provider.invalidateCredentials?.('tokens');

  expect([newer, await provider.tokens()]).toEqual([tokens('bar'), undefined]);
});

test('a renewal that never answers does not hold up the next one', async () => {
  const fetch = await connectorFetch(await added());

  const late = new AbortController();

  const answers = [
    () => {
      late.abort();

      return new Promise<Response>(() => {});
    },
    async () => Response.json('bar'),
  ];

  const { url } = track(serve(async () => answers.shift()!()));

  const renew = () =>
    fetch(url, {
      body: new URLSearchParams({ refresh_token: 'foo' }),
      method: 'POST',
    });

  spyOn(AbortSignal, 'timeout').mockReturnValueOnce(late.signal);

  expect([
    await renew().catch(({ name }: Error) => name),
    await (await renew()).json(),
  ]).toEqual(['AbortError', 'bar']);
});

test('signing in from two tabs finishes the one that opened last', async () => {
  const row = await added();

  const first = connectorAuth(row, () => undefined);
  const second = connectorAuth(row, () => undefined);

  const states = [await first.state!(), await second.state!()];

  await second.saveCodeVerifier('foo');
  await first.saveCodeVerifier('bar');

  expect([
    await Promise.all(states.map((state) => checkState(row.id, state))),
    await first.codeVerifier(),
  ]).toEqual([[true, false], 'bar']);
});

test('a new sign-in takes the place of an API key saved before', async () => {
  const row = await added();

  await db
    .update(schema.connectorAuth)
    .set({
      state: sealSecret(
        { apiKey: 'foo', nonce: 'bar', tokens: tokens('baz') },
        `connector:${row.id}`
      ),
    })
    .where(eq(schema.connectorAuth.connectorId, row.id));

  const provider = renewalAuth(row);

  const before = [await connectorKey(row.id), await provider.tokens()];

  await provider.saveTokens(tokens('bob'));

  expect([
    before,
    [await connectorKey(row.id), await provider.tokens()],
  ]).toEqual([
    ['foo', undefined],
    [undefined, tokens('bob')],
  ]);
});
