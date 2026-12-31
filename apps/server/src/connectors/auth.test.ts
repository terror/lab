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
  connectorFetch,
  connectorKey,
  finishingAuth,
  renewalAuth,
  startedSignIn,
  startingAuth,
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
    body: new URLSearchParams({
      client_id: 'bar',
      grant_type: 'refresh_token',
      refresh_token: 'foo',
    }),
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

async function start(row: Parameters<typeof startingAuth>[0], client: string) {
  const provider = startingAuth(row, () => undefined);

  await provider.saveClientInformation?.({ client_id: client });

  return {
    save: () => provider.saveCodeVerifier(client),
    state: (await provider.state?.()) ?? '',
  };
}

test('signing in from two tabs finishes the one that opened last', async () => {
  const row = await added();

  const [first, second] = [await start(row, 'foo'), await start(row, 'bar')];

  await second.save();
  await first.save();

  expect([
    await startedSignIn(row.id, first.state),
    await startedSignIn(row.id, second.state),
  ]).toEqual([
    {
      client: { client_id: 'foo' },
      nonce: expect.any(String),
      verifier: 'foo',
    },
    undefined,
  ]);
});

test('a sign-in replaces the one before it, also while that is being renewed', async () => {
  const row = await added();

  const signIn = async (name: string) => {
    const { save, state } = await start(row, name);

    await save();

    const started = await startedSignIn(row.id, state);

    return () => finishingAuth(row, started!).saveTokens(tokens(name));
  };

  await (
    await signIn('foo')
  )();

  const renewal = renewalAuth(row);

  const renewing = [await renewal.clientInformation(), await renewal.tokens()];

  const finish = await signIn('bar');

  await renewal.saveTokens(tokens('baz'));

  const during = await renewal.tokens();

  await finish();

  await renewal.saveTokens(tokens('qux'));

  const next = renewalAuth(row);

  expect({
    after: [await next.clientInformation(), await next.tokens()],
    during,
    ended: await renewal.tokens(),
    renewing,
  }).toEqual({
    after: [{ client_id: 'bar' }, tokens('bar')],
    during: tokens('baz'),
    ended: undefined,
    renewing: [{ client_id: 'foo' }, tokens('foo')],
  });
});

test('a sign-in started before sign-ins kept their own client still finishes', async () => {
  const row = await added();

  await db
    .update(schema.connectorAuth)
    .set({
      state: sealSecret(
        { client: { client_id: 'foo' }, nonce: 'bar', verifier: 'baz' },
        `connector:${row.id}`
      ),
    })
    .where(eq(schema.connectorAuth.connectorId, row.id));

  expect(await startedSignIn(row.id, `${row.id}.bar`)).toEqual({
    client: { client_id: 'foo' },
    nonce: 'bar',
    verifier: 'baz',
  });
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
