import { expect, test } from 'bun:test';

import { connect } from '../../test/agent';
import { signIn } from '../../test/auth';
import { call } from '../../test/client';
import app from '../app';

test('an agent connects by signing in and lists the tools', async () => {
  const { client, connected } = (await connect(await signIn())).open();

  await connected;

  const { tools } = await client.listTools();

  expect(tools.map(({ annotations, name }) => [name, annotations])).toEqual([
    ['chat_list', { readOnlyHint: true }],
    ['trace_failures', { readOnlyHint: true }],
    ['trace_read', { readOnlyHint: true }],
    ['trace_step', { readOnlyHint: true }],
  ]);
});

test('the sign-in request reaches the page whole', async () => {
  const response = await app.request('/api/mcp/connect?foo=1&bar=baz%20qux');

  expect([response.status, response.headers.get('location')]).toEqual([
    302,
    '/connect?request=foo%3D1%26bar%3Dbaz%2520qux',
  ]);
});

test('only an agent’s owner can disconnect it', async () => {
  const headers = await signIn();

  await connect(headers);

  const { body } = await call(headers, 'GET', '/mcp/agents');

  const path = `/mcp/agents/${body.agents[0].id}`;

  expect([
    await call(await signIn(), 'DELETE', path),
    await call(headers, 'DELETE', path),
  ]).toEqual([
    { body: { error: 'Agent not found' }, status: 404 },
    { body: { agents: [] }, status: 200 },
  ]);
});

test('only POST reaches the server', async () => {
  const response = await app.request('/api/mcp');

  expect([response.status, response.headers.get('allow')]).toEqual([
    405,
    'POST',
  ]);
});
