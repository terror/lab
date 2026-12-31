import { schema } from '@lab/db';
import { expect, setSystemTime, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { connect } from '../../test/agent';
import { signIn } from '../../test/auth';
import { call } from '../../test/client';
import app from '../app';
import { db } from '../core/db';
import { env } from '../env';

const HOUR = 60 * 60_000;

async function ping(token: string) {
  const response = await app.request(
    '/api/mcp',
    {
      body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'ping' }),
      headers: {
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      method: 'POST',
    },
    { timeout: () => undefined }
  );

  return {
    challenge: response.headers.get('www-authenticate'),
    status: response.status,
  };
}

const refused = {
  challenge:
    'Bearer resource_metadata="http://localhost:3000/.well-known/oauth-protected-resource/api/mcp", scope="offline_access"',
  status: 401,
};

test('agents are listed until they are disconnected', async () => {
  const headers = await signIn();

  const [first, second] = [
    await connect(headers, 'bar'),
    await connect(headers, 'baz'),
  ];

  const { body } = await call(headers, 'GET', '/mcp/agents');

  const agents = body.agents as { id: string; name: string }[];

  const bar = agents.find(({ name }) => name === 'bar');

  await call(headers, 'DELETE', `/mcp/agents/${bar?.id}`);

  const left = await call(headers, 'GET', '/mcp/agents');

  expect({
    first: await ping(first.saved.tokens?.access_token ?? ''),
    left: left.body.agents.map(({ name }: { name: string }) => name),
    names: agents.map(({ name }) => name).toSorted(),
    second: await ping(second.saved.tokens?.access_token ?? ''),
    shape: Object.keys(agents[0] ?? {}).toSorted(),
  }).toEqual({
    first: refused,
    left: ['baz'],
    names: ['bar', 'baz'],
    second: { challenge: null, status: 200 },
    shape: ['changes', 'connectedAt', 'control', 'id', 'name', 'usedAt'],
  });
});

test('an agent stays signed in after its token expires and you sign out', async () => {
  const headers = await signIn();

  const agent = await connect(headers);

  const token = agent.saved.tokens?.access_token ?? '';

  await call(headers, 'POST', '/auth/sign-out', {});

  setSystemTime(new Date(Date.now() + 2 * HOUR));

  const expired = await ping(token);

  await agent.open().connected;

  expect({
    expired,
    renewed: await ping(agent.saved.tokens?.access_token ?? ''),
  }).toEqual({
    expired: refused,
    renewed: { challenge: null, status: 200 },
  });
});

test('a token stops working once its agent is no longer approved', async () => {
  const { saved } = await connect(await signIn());

  await db
    .delete(schema.oauthConsent)
    .where(eq(schema.oauthConsent.clientId, saved.client?.client_id ?? ''));

  expect(await ping(saved.tokens?.access_token ?? '')).toEqual(refused);
});

test('renewing leaves nothing behind once an agent is no longer approved', async () => {
  const { saved } = await connect(await signIn());

  const id = saved.client?.client_id ?? '';

  await db
    .delete(schema.oauthConsent)
    .where(eq(schema.oauthConsent.clientId, id));

  const response = await app.request('/api/auth/oauth2/token', {
    body: new URLSearchParams({
      client_id: id,
      grant_type: 'refresh_token',
      refresh_token: saved.tokens?.refresh_token ?? '',
    }),
    method: 'POST',
  });

  const left = [schema.oauthAccessToken, schema.oauthRefreshToken].map(
    (table) => db.$count(table, eq(table.clientId, id))
  );

  expect({
    body: await response.json(),
    left: await Promise.all(left),
    status: response.status,
  }).toEqual({
    body: {
      error: 'invalid_grant',
      error_description: 'This agent is no longer connected',
    },
    left: [0, 0],
    status: 400,
  });
});

test('an agent that names no resource connects', async () => {
  const { saved } = await connect(await signIn(), 'foo', {
    validateResourceURL: async () => undefined,
  });

  expect(await ping(saved.tokens?.access_token ?? '')).toEqual({
    challenge: null,
    status: 200,
  });
});

test('an agent is refused when its owner loses access', async () => {
  const { saved } = await connect(await signIn());

  env.LAB_ALLOWED_EMAILS = [];

  expect(await ping(saved.tokens?.access_token ?? '')).toEqual({
    challenge: null,
    status: 403,
  });
});
