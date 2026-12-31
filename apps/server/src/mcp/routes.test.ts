import { expect, test } from 'bun:test';

import { agent, connect } from '../../test/agent';
import { signIn } from '../../test/auth';
import { call } from '../../test/client';
import app from '../app';

test('an agent connects by signing in and lists the tools', async () => {
  const { client, connected } = (await connect(await signIn())).open();

  await connected;

  const { tools } = await client.listTools();

  const changes = { destructiveHint: false, readOnlyHint: false };

  const deletes = { destructiveHint: true, readOnlyHint: false };

  const looks = { destructiveHint: false, readOnlyHint: true };

  expect(tools.map(({ annotations, name }) => [name, annotations])).toEqual([
    ['chat_list', { readOnlyHint: true }],
    ['trace_failures', { readOnlyHint: true }],
    ['trace_read', { readOnlyHint: true }],
    ['trace_step', { readOnlyHint: true }],
    ['chat_answer', changes],
    ['chat_retry', changes],
    ['chat_send', changes],
    ['chat_start', changes],
    ['chat_stop', changes],
    ['chat_wait', { readOnlyHint: true }],
    ['model_list', { readOnlyHint: true }],
    ['chat_delete', deletes],
    ['chat_move', changes],
    ['chat_pin', changes],
    ['chat_rename', changes],
    ['remember', changes],
    ['forget', deletes],
    ['memory_list', looks],
    ['memory_read', looks],
    ['memory_update', deletes],
    ['project_create', changes],
    ['project_delete', deletes],
    ['project_file_delete', deletes],
    ['project_file_list', looks],
    ['project_list', looks],
    ['project_read', looks],
    ['project_update', deletes],
    ['schedule_delete', deletes],
    ['schedule_list', looks],
    ['schedule_run', changes],
    ['schedule_update', changes],
    ['skill_create', changes],
    ['skill_delete', deletes],
    ['skill_list', looks],
    ['skill_read', looks],
    ['skill_update', deletes],
    ['trash_list', looks],
    ['trash_purge', deletes],
    ['trash_restore', changes],
    ['command_list', looks],
    ['command_run', deletes],
  ]);

  expect(
    tools.find(({ name }) => name === 'schedule_delete')?.description
  ).toBe('Delete a scheduled task. Ask the user first.');

  expect(
    tools.find(({ name }) => name === 'schedule_update')?.description
  ).not.toContain('prompt');
});

test('the sign-in request reaches the page whole', async () => {
  const response = await app.request('/api/mcp/connect?foo=1&bar=baz%20qux');

  expect([response.status, response.headers.get('location')]).toEqual([
    302,
    '/connect?request=foo%3D1%26bar%3Dbaz%2520qux',
  ]);
});

test('only an agent’s owner can let it make changes or disconnect it', async () => {
  const headers = await signIn();

  const other = await signIn();

  await connect(headers);

  const { body } = await call(headers, 'GET', '/mcp/agents');

  const [connected] = body.agents;

  const path = `/mcp/agents/${connected.id}`;

  const missing = { body: { error: 'Agent not found' }, status: 404 };

  expect({
    changes: connected.changes,
    replies: [
      await call(other, 'PUT', path, { changes: true }),
      await call(headers, 'PUT', path, { changes: true }),
      await call(other, 'DELETE', path),
      await call(headers, 'DELETE', path),
    ],
  }).toEqual({
    changes: false,
    replies: [
      missing,
      { body: { agents: [{ ...connected, changes: true }] }, status: 200 },
      missing,
      { body: { agents: [] }, status: 200 },
    ],
  });
});

test('an agent that asks too often is told to wait', async () => {
  const use = await agent(await signIn());

  const answers = await Promise.all(
    Array.from({ length: 120 }, () =>
      use('chat_list').then(
        () => 'answered',
        ({ code }: { code: number }) => code
      )
    )
  );

  expect(new Set(answers)).toEqual(new Set(['answered', 429]));
});

test('only POST reaches the server', async () => {
  const response = await app.request('/api/mcp');

  expect([response.status, response.headers.get('allow')]).toEqual([
    405,
    'POST',
  ]);
});
