import { schema } from '@lab/db';
import { expect, test } from 'bun:test';

import { approve, connect, newAgent } from '../../test/agent';
import { signIn } from '../../test/auth';
import { call } from '../../test/client';
import app from '../app';
import { db } from '../core/db';

async function registered(redirect: string) {
  const { body } = await call(new Headers(), 'POST', '/auth/oauth2/register', {
    client_name: 'foo',
    redirect_uris: [redirect],
    token_endpoint_auth_method: 'none',
  });

  return body.client_id as string | undefined;
}

async function asked(redirect: string) {
  const client = await registered(redirect);

  if (!client) {
    return 'not registered';
  }

  const query = new URLSearchParams({
    client_id: client,
    code_challenge: 'a'.repeat(43),
    code_challenge_method: 'S256',
    redirect_uri: redirect,
    resource: 'http://localhost:3000/api/mcp',
    response_type: 'code',
    state: 'bar',
  });

  const response = await app.request(
    `/api/auth/oauth2/authorize?${query.toString()}`,
    {
      headers: await signIn(),
    }
  );

  return new URL(response.headers.get('location') ?? '', 'http://foo').pathname;
}

test('access goes only to your own device or an agent known to hand it back', async () => {
  expect({
    app: await asked('cursor://anysphere.cursor-mcp/oauth/callback'),
    browser: await asked('googlechromes://foo.com/callback'),
    cursor: await asked('https://www.cursor.com/agents/mcp/oauth/callback'),
    lookalike: await asked('https://www.cursor.com/foo'),
    local: await asked('http://127.0.0.1:1234/callback'),
    script: await asked('javascript:foo'),
    website: await asked('https://foo.com/callback'),
  }).toEqual({
    app: '/api/mcp/connect',
    browser: '/api/auth/error',
    cursor: '/api/mcp/connect',
    lookalike: '/api/auth/error',
    local: '/api/mcp/connect',
    script: 'not registered',
    website: '/api/auth/error',
  });
});

test('an agent that connected before still has to ask', async () => {
  const headers = await signIn();

  const { saved } = await connect(headers);

  const again = new URL(saved.url ?? '');

  again.searchParams.delete('prompt');

  const response = await app.request(again, { headers });

  expect(
    new URL(response.headers.get('location') ?? '', 'http://foo').pathname
  ).toBe('/api/mcp/connect');
});

test('refusing an agent gives it no access', async () => {
  const headers = await signIn();

  const { open, saved } = newAgent();

  await open().connected.catch(() => undefined);

  const answered = await approve(
    headers,
    saved.url ?? new URL('http://foo'),
    false
  );

  const { body } = await call(headers, 'GET', '/mcp/agents');

  expect({
    agents: body.agents,
    code: answered.searchParams.get('code'),
    error: answered.searchParams.get('error'),
  }).toEqual({ agents: [], code: null, error: 'access_denied' });
});

test('tokens are stored only as hashes', async () => {
  const { saved } = await connect(await signIn());

  const stored = JSON.stringify([
    await db.select().from(schema.oauthAccessToken),
    await db.select().from(schema.oauthRefreshToken),
  ]);

  const { access_token: access = '', refresh_token: refresh = '' } =
    saved.tokens ?? {};

  expect([access, refresh].map((token) => stored.includes(token))).toEqual([
    false,
    false,
  ]);
});

test('signing in to Lab first comes back to the agent’s request', async () => {
  const { open, saved } = newAgent();

  await open().connected.catch(() => undefined);

  const asking = await app.request(saved.url ?? '');

  const page = await app.request(asking.headers.get('location') ?? '');

  const { body, status } = await call(
    new Headers(),
    'POST',
    '/auth/sign-in/social',
    { callbackURL: page.headers.get('location'), provider: 'google' }
  );

  expect([status, new URL(body.url).hostname]).toEqual([
    200,
    'accounts.google.com',
  ]);
});
