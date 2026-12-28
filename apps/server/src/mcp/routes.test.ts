import { schema } from '@lab/db';
import { expect, setSystemTime, test } from 'bun:test';

import { connect } from '../../test/agent';
import { signIn } from '../../test/auth';
import { call } from '../../test/client';
import app from '../app';
import { db } from '../core/db';
import { env } from '../env';

async function status(key: string) {
  const response = await app.request('/api/mcp', {
    body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'ping' }),
    headers: {
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
    },
    method: 'POST',
  });

  return response.status;
}

test('a coding agent connects with a key until it is replaced or deleted', async () => {
  setSystemTime(new Date(0));

  const headers = await signIn();

  const saved = async () => (await call(headers, 'GET', '/mcp/key')).body.key;

  const create = async () =>
    (await call(headers, 'POST', '/mcp/key')).body.key as string;

  const none = await saved();
  const first = await create();
  const unused = await saved();

  const client = await connect(first);

  const { tools } = await client.listTools();

  const used = await saved();
  const second = await create();
  const replaced = [await status(first), await status(second)];

  await call(headers, 'DELETE', '/mcp/key');

  const createdAt = new Date(0).toISOString();

  expect({
    deleted: await status(second),
    none,
    replaced,
    tools: tools.map(({ annotations, name }) => [name, annotations]),
    unused,
    used,
  }).toEqual({
    deleted: 401,
    none: null,
    replaced: [401, 200],
    tools: [
      ['chat_list', { readOnlyHint: true }],
      ['trace_failures', { readOnlyHint: true }],
      ['trace_read', { readOnlyHint: true }],
      ['trace_step', { readOnlyHint: true }],
    ],
    unused: { createdAt, usedAt: null },
    used: { createdAt, usedAt: createdAt },
  });
});

test('a key is stored only as a hash', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/mcp/key');

  expect(JSON.stringify(await db.select().from(schema.agentKey))).not.toContain(
    body.key
  );
});

test('a key stops working when its owner loses access', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/mcp/key');

  env.LAB_ALLOWED_EMAILS = [];

  expect(await status(body.key)).toBe(403);
});

test('only POST reaches the server', async () => {
  const response = await app.request('/api/mcp');

  expect([response.status, response.headers.get('allow')]).toEqual([
    405,
    'POST',
  ]);
});
