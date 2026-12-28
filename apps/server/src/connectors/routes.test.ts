import { fauxAssistantMessage, fauxToolCall } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { afterEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { signIn, signInAdmin } from '../../test/auth';
import {
  answer,
  answered,
  call,
  chat,
  raw,
  settle,
  stopsQuickly,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import {
  serveBrokenMcp,
  serveEndlessMcp,
  serveExpiringMcp,
  serveMcp,
  serveProtectedMcp,
  serveStalledMcp,
} from '../../test/mcp';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { registry } from '../core/registry';
import { env } from '../env';
import {
  connectorState,
  refreshConnector,
  retryConnectors,
  startConnectors,
} from './connections';

const servers: { stop: () => void }[] = [];

function track<T extends { stop: () => void }>(server: T) {
  servers.push(server);

  return server;
}

function mcp() {
  return track(serveMcp()).url;
}

afterEach(async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'GET', '/connectors');

  for (const { id } of body.connectors) {
    await call(headers, 'DELETE', `/connectors/${id}`);
  }

  for (const server of servers.splice(0)) {
    server.stop();
  }
});

test('connectors list the tools of their server', async () => {
  const headers = await signInAdmin();

  const url = mcp();

  const { body, status } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url,
  });

  expect({ body, status }).toEqual({
    body: {
      connectors: [
        {
          enabled: true,
          error: null,
          id: body.connectors[0].id,
          name: 'Foo',
          status: 'connected',
          tools: [
            { description: 'bar', name: 'read', readOnly: true },
            { description: 'baz', name: 'write', readOnly: false },
          ],
          trustReadOnly: false,
          url,
        },
      ],
    },
    status: 201,
  });
});

test('connectors can be turned off, renamed only to unique names, and deleted', async () => {
  const headers = await signInAdmin();

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: mcp() });

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Bar',
    url: mcp(),
  });

  const [foo, bar] = body.connectors;

  expect(
    await call(headers, 'PATCH', `/connectors/${bar.id}`, { name: 'foo' })
  ).toEqual({
    body: { error: 'A connector with that name already exists' },
    status: 409,
  });

  const off = await call(headers, 'PATCH', `/connectors/${foo.id}`, {
    enabled: false,
  });

  expect(
    off.body.connectors.map(
      ({ status, tools }: { status: string; tools: unknown[] }) => [
        status,
        tools.length,
      ]
    )
  ).toEqual([
    ['off', 0],
    ['connected', 2],
  ]);

  await call(headers, 'DELETE', `/connectors/${foo.id}`);

  expect(
    (await call(headers, 'GET', '/connectors')).body.connectors.map(
      ({ name }: { name: string }) => name
    )
  ).toEqual(['Bar']);
});

test('a connector needs a full URL', async () => {
  const headers = await signInAdmin();

  expect(
    await call(headers, 'POST', '/connectors', { name: 'Foo', url: 'foo' })
  ).toEqual({
    body: { error: 'Enter a full URL, like https://example.com/mcp' },
    status: 400,
  });
});

test('adding the same connector twice at once adds it once', async () => {
  const headers = await signInAdmin();

  const connector = { name: 'Foo', url: mcp() };

  const added = await Promise.all([
    call(headers, 'POST', '/connectors', connector),
    call(headers, 'POST', '/connectors', connector),
  ]);

  expect(added.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([
    201, 409,
  ]);
});

test('connectors keep being tried again when one breaks at startup', async () => {
  const headers = await signInAdmin();

  const { id: ownerId } = (await call(headers, 'GET', '/auth/get-session')).body
    .user;

  const connector = { name: 'Foo', ownerId, url: mcp() };

  await db.insert(schema.connector).values([connector, connector]);

  const timers = spyOn(globalThis, 'setInterval');

  await startConnectors(1_000);

  const delays = timers.mock.calls.map(([, delay]) => delay);

  timers.mockRestore();

  expect(delays).toContain(300_000);
});

test('a connector change needs a field to change', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  expect(
    await call(headers, 'PATCH', `/connectors/${body.connectors[0].id}`, {})
  ).toEqual({ body: { error: 'Nothing to change' }, status: 400 });
});

test('unreachable connectors report why', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: 'http://127.0.0.1:1/mcp',
  });

  expect([body.connectors[0].status, body.connectors[0].error]).toEqual([
    'error',
    'ECONNREFUSED: Unable to connect. Is the computer able to access the url?',
  ]);
});

test('a long error from a server is cut short', async () => {
  const { url } = track(serveBrokenMcp('foo'.repeat(1000)));

  const { body } = await call(await signInAdmin(), 'POST', '/connectors', {
    name: 'Foo',
    url,
  });

  expect(body.connectors[0].error).toBe(
    `Streamable HTTP error: Error POSTing to endpoint: ${'foo'.repeat(1000)}`.slice(
      0,
      300
    )
  );
});

test('servers that keep paging their tools fail to connect', async () => {
  const headers = await signInAdmin();

  const server = track(serveEndlessMcp());

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: server.url,
  });

  expect([body.connectors[0].status, body.connectors[0].error]).toEqual([
    'error',
    'The server lists too many tools',
  ]);
});

test('the agent finds connector tools and asks before using them, even ones that say they only read', async () => {
  const headers = await signInAdmin();

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: mcp() });

  script(
    toolCall('tool_search', { query: 'foo' }),
    toolCall('mcp__foo__read', { value: 'qux' }, 'foo'),
    toolCall('mcp__foo__write', { value: 'qux' }, 'baz'),
    fauxAssistantMessage('bar')
  );

  const id = await answered(headers, [
    ['foo', 'approved'],
    ['baz', 'approved'],
  ]);

  expect({
    details: (await toolDetails(headers, id)).slice(1),
    outputs: await toolOutputs(headers, id),
  }).toEqual({
    details: [
      {
        approval: {
          action: 'Use read from Foo',
          decision: 'approved',
          summary: ['value: "qux"'],
        },
      },
      {
        approval: {
          action: 'Use write from Foo',
          decision: 'approved',
          summary: ['value: "qux"'],
        },
      },
    ],
    outputs: [
      'Loaded 2 tools. They are available from your next call:\n- mcp__foo__read: bar\n- mcp__foo__write: baz',
      'read qux',
      'wrote qux',
    ],
  });
});

test('a connector whose session expired connects again and still answers', async () => {
  const headers = await signInAdmin();

  const server = track(serveExpiringMcp());

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: server.url });

  server.expire();

  script(
    toolCall('tool_search', { query: 'foo' }),
    toolCall('mcp__foo__write', { value: 'qux' }, 'baz'),
    fauxAssistantMessage('bar')
  );

  const id = await answered(headers, [['baz', 'approved']]);

  expect((await toolOutputs(headers, id)).at(-1)).toBe('wrote qux');
});

test('a connector that couldn’t connect is tried again', async () => {
  const headers = await signInAdmin();

  const server = track(serveMcp());

  const { id: ownerId } = (await call(headers, 'GET', '/auth/get-session')).body
    .user;

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: 'http://127.0.0.1:1/mcp',
  });

  const [{ id, status }] = body.connectors;

  await db
    .update(schema.connector)
    .set({ url: server.url })
    .where(eq(schema.connector.ownerId, ownerId));

  await retryConnectors();

  const { connectors } = (await call(headers, 'GET', '/connectors')).body;

  expect([
    status,
    connectors.map((connector: { id: number; status: string }) => [
      connector.id,
      connector.status,
    ]),
  ]).toEqual(['error', [[id, 'connected']]]);
});

test('connector approvals show every argument in full', async () => {
  const headers = await signInAdmin();

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: mcp() });

  const value = 'a'.repeat(300);

  script(
    toolCall('tool_search', { query: 'foo' }),
    toolCall('mcp__foo__write', { value }, 'baz'),
    fauxAssistantMessage('bar')
  );

  const id = await answered(headers, [['baz', 'denied']]);

  expect((await toolDetails(headers, id))[1]).toEqual({
    approval: {
      action: 'Use write from Foo',
      decision: 'denied',
      summary: [`value: "${value}"`],
    },
  });
});

test('a connector the user trusts runs its read-only tools without asking, also from scripts', async () => {
  const headers = await signInAdmin();

  const { body: added } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  const trusted = await call(
    headers,
    'PUT',
    `/connectors/${added.connectors[0].id}/trust`,
    { readOnly: true }
  );

  script(
    toolCall('codemode', {
      code: 'return await tools.mcp__foo__read({ value: "qux" });',
    }),
    toolCall('tool_search', { query: 'foo' }),
    toolCall('mcp__foo__write', { value: 'qux' }, 'baz'),
    fauxAssistantMessage('bar')
  );

  const id = await answered(headers, [['baz', 'approved']]);

  const [ran, ...outputs] = await toolOutputs(headers, id);

  expect({
    details: (await toolDetails(headers, id)).slice(1),
    outputs,
    trusted: trusted.body.connectors[0].trustReadOnly,
  }).toEqual({
    details: [
      { loaded: ['mcp__foo__read', 'mcp__foo__write'] },
      {
        approval: {
          action: 'Use write from Foo',
          decision: 'approved',
          summary: ['value: "qux"'],
        },
      },
    ],
    outputs: [
      'Loaded 2 tools. They are available from your next call:\n- mcp__foo__read: bar\n- mcp__foo__write: baz',
      'wrote qux',
    ],
    trusted: true,
  });

  expect(ran).toMatch(
    /^Script completed\nWall time \d+\.\d seconds\nOutput:\nread qux$/
  );
});

test('the end of a long connector result can be read', async () => {
  const headers = await signInAdmin();

  const { body: added } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  await call(headers, 'PUT', `/connectors/${added.connectors[0].id}/trust`, {
    readOnly: true,
  });

  script(
    toolCall('tool_search', { query: 'foo' }),
    toolCall('mcp__foo__read', { value: 'a'.repeat(130_000) }, 'bar'),
    toolCall('tool_output_read', { call_id: 'bar', offset: 130_000 }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  expect((await toolOutputs(headers, id)).at(-1)).toBe(
    'aaaaa\n\n[End of output at character 130005.]'
  );
});

test('connector tools get five minutes to answer', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  await call(headers, 'PUT', `/connectors/${body.connectors[0].id}/trust`, {
    readOnly: true,
  });

  const callTool = spyOn(Client.prototype, 'callTool');

  script(
    toolCall('tool_search', { query: 'foo' }),
    toolCall('mcp__foo__read', { value: 'bar' }),
    fauxAssistantMessage('baz')
  );

  await chat(headers, { content: 'foo' });

  expect(callTool.mock.calls).toEqual([
    [
      { arguments: { value: 'bar' }, name: 'read' },
      undefined,
      { signal: expect.any(AbortSignal), timeout: 300_000 },
    ],
  ]);
});

test('stopping a chat stops its connector call', async () => {
  const headers = await signInAdmin();

  const waiting = Promise.withResolvers<void>();

  const server = track(serveMcp([], waiting.resolve));

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: server.url });

  script(
    toolCall('tool_search', { query: 'wait' }),
    toolCall('mcp__foo__wait', {}, 'bar')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await answer(headers, body.id, 'bar', 'approved');

  await waiting.promise;

  await stopsQuickly(headers, body.id);
});

test('connectors belong to the user who added them', async () => {
  const admin = await signInAdmin();
  const other = await signIn();

  const { body } = await call(admin, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  script(
    toolCall('tool_search', { query: 'foo' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(other, { content: 'foo' });

  expect({
    deleted: await call(
      other,
      'DELETE',
      `/connectors/${body.connectors[0].id}`
    ),
    listed: (await call(other, 'GET', '/connectors')).body,
    outputs: await toolOutputs(other, id),
  }).toEqual({
    deleted: { body: { error: 'Connector not found' }, status: 404 },
    listed: { connectors: [] },
    outputs: [
      '<harness>\n[error] Tool tool_search is not available\n</harness>',
    ],
  });
});

test('only the admin can connect to private addresses', async () => {
  const headers = await signIn();

  const add = (url: string) =>
    call(headers, 'POST', '/connectors', { name: 'Foo', url });

  expect([await add(mcp()), await add('https://foo.invalid')]).toEqual([
    {
      body: { error: 'Connectors can only reach public internet addresses' },
      status: 400,
    },
    { body: { error: 'Couldn’t find foo.invalid' }, status: 400 },
  ]);
});

test('a connector with a bad address is refused before asking', async () => {
  const headers = await signIn();

  script(
    toolCall('connector_add', { name: 'Foo', url: 'http://127.0.0.1' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolOutputs(headers, id)).toEqual([
    'Connectors can only reach public internet addresses',
  ]);
});

test('an approved connector that can’t be added keeps its approval', async () => {
  const headers = await signInAdmin();

  const url = mcp();

  await call(headers, 'POST', '/connectors', { name: 'Foo', url });

  script(
    toolCall('connector_add', { name: 'Foo', url }, 'foo'),
    fauxAssistantMessage('bar')
  );

  const id = await answered(headers, [['foo', 'approved']]);

  expect(await toolDetails(headers, id)).toEqual([
    {
      approval: {
        action: 'Add the “Foo” connector',
        decision: 'approved',
        summary: [url, 'Lab will be able to use its tools in your chats.'],
      },
      error: {
        issues: [],
        kind: 'failed',
        message: 'A connector with that name already exists',
      },
    },
  ]);
});

test('an approved connector call that fails keeps its error', async () => {
  const headers = await signInAdmin();

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: mcp() });

  spyOn(Client.prototype, 'callTool').mockRejectedValueOnce(new Error('bar'));

  script(
    toolCall('tool_search', { query: 'foo' }),
    toolCall('mcp__foo__write', { value: 'qux' }, 'baz'),
    fauxAssistantMessage('bar')
  );

  const id = await answered(headers, [['baz', 'approved']]);

  expect((await toolDetails(headers, id))[1]).toEqual({
    approval: {
      action: 'Use write from Foo',
      decision: 'approved',
      summary: ['value: "qux"'],
    },
    error: { issues: [], kind: 'failed', message: 'bar' },
  });
});

test('tools that ask the user are only offered to the model', async () => {
  const headers = await signInAdmin();

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: mcp() });

  script(
    toolCall('codemode', {
      code: 'const names = new Set(ALL_TOOLS.map(({ name }) => name)); return ["connector_add", "connector_remove", "connector_update", "mcp__foo__read", "mcp__foo__write", "schedule_update"].filter((name) => names.has(name));',
    }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolOutputs(headers, id)).toEqual([
    expect.stringMatching(
      /^Script completed\nWall time \d+\.\d seconds\nOutput:\n\[\]$/
    ),
  ]);
});

test('the agent manages connectors with the user’s approval', async () => {
  const headers = await signInAdmin();

  const url = `${mcp()}?key=foo`;

  const { host } = new URL(url);

  script(
    toolCall('connector_add', { name: 'Foo', url }, 'foo'),
    toolCall('connector_list', {}),
    fauxAssistantMessage('bar')
  );

  const id = await answered(headers, [['foo', 'approved']]);

  const [connector] = (await call(headers, 'GET', '/connectors')).body
    .connectors;

  script(
    toolCall('connector_update', { id: connector.id, name: 'Bar' }),
    toolCall('connector_remove', { id: connector.id }, 'baz'),
    fauxAssistantMessage('bar')
  );

  await call(headers, 'POST', `/conversations/${id}/messages`, {
    content: 'bar',
  });

  await answer(headers, id, 'baz', 'approved');

  await settle(id);

  expect({
    connectors: (await call(headers, 'GET', '/connectors')).body.connectors,
    outputs: await toolOutputs(headers, id),
  }).toEqual({
    connectors: [],
    outputs: [
      `Added the connector.\n- [${connector.id}] Foo (${host}): connected, 2 tools`,
      `- [${connector.id}] Foo (${host}): connected, 2 tools`,
      `Updated the connector.\n- [${connector.id}] Bar (${host}): connected, 2 tools`,
      `Removed the connector.\n- [${connector.id}] Bar (${host}): connected, 2 tools`,
    ],
  });
});

test('approvals name the connector they change', async () => {
  const headers = await signInAdmin();

  const url = `${mcp()}?key=foo`;

  const { host } = new URL(url);

  const [connector] = (
    await call(headers, 'POST', '/connectors', { name: 'Foo', url })
  ).body.connectors;

  script(
    toolCall('connector_update', { enabled: true, id: 1_000_000 }),
    toolCall(
      'connector_update',
      { enabled: true, id: connector.id, name: 'Bar' },
      'foo'
    ),
    toolCall('connector_remove', { id: 1_000_000 }),
    toolCall('connector_remove', { id: connector.id }, 'bar'),
    fauxAssistantMessage('baz')
  );

  const id = await answered(headers, [
    ['foo', 'denied'],
    ['bar', 'denied'],
  ]);

  expect({
    details: await toolDetails(headers, id),
    outputs: await toolOutputs(headers, id),
  }).toEqual({
    details: [
      {
        error: {
          issues: [],
          kind: 'failed',
          message: 'Connector not found',
        },
      },
      {
        approval: {
          action: 'Turn on the “Foo” connector',
          decision: 'denied',
          summary: [
            host,
            'Name: Bar',
            'Lab will be able to use its tools in your chats.',
          ],
        },
      },
      {
        error: {
          issues: [],
          kind: 'failed',
          message: 'Connector not found',
        },
      },
      {
        approval: {
          action: 'Remove the “Foo” connector',
          decision: 'denied',
          summary: [host, 'Lab will no longer be able to use its tools.'],
        },
      },
    ],
    outputs: [
      'Connector not found',
      'The user declined to turn it on.',
      'Connector not found',
      'The user declined to remove it.',
    ],
  });
});

test('connectors that need sign-in connect after the user authorizes them', async () => {
  const headers = await signInAdmin();

  const server = track(serveProtectedMcp());

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: server.url,
  });

  const [connector] = body.connectors;

  const authorize = await raw(headers, `/connectors/${connector.id}/authorize`);

  const location = new URL(authorize.headers.get('location') ?? '');

  const state = location.searchParams.get('state') ?? '';

  const expired = await raw(
    headers,
    `/connectors/callback?code=baz&state=${connector.id}.qux`
  );

  const finish = () =>
    raw(
      headers,
      `/connectors/callback?code=baz&state=${encodeURIComponent(state)}`
    );

  server.setDown(true);

  const failed = await finish();

  server.setDown(false);

  const finished = await finish();

  const [after] = (await call(headers, 'GET', '/connectors')).body.connectors;

  expect({
    after: [after.status, after.tools.length],
    authorize: [authorize.status, location.pathname],
    before: connector.status,
    expired: [expired.status, expired.headers.get('location')],
    failed: [failed.status, failed.headers.get('location')],
    finished: [finished.status, finished.headers.get('location')],
  }).toEqual({
    after: ['connected', 2],
    authorize: [302, '/authorize'],
    before: 'unauthorized',
    expired: [302, '/settings?section=connectors&error=expired'],
    failed: [302, '/settings?section=connectors&error=failed'],
    finished: [302, '/settings?section=connectors'],
  });
});

async function startSignIn(headers: Headers, url: string) {
  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url,
  });

  const [{ id }] = body.connectors;

  const authorize = await raw(headers, `/connectors/${id}/authorize`);

  const { searchParams } = new URL(authorize.headers.get('location') ?? '');

  return { id: id as number, state: searchParams.get('state') };
}

async function signInConnector(headers: Headers, url: string) {
  const { id, state } = await startSignIn(headers, url);

  await raw(headers, `/connectors/callback?code=baz&state=${state}`);

  return id;
}

test('a sign-in only comes back from the server it started with', async () => {
  const headers = await signInAdmin();

  const server = track(serveProtectedMcp('/'));

  const { state } = await startSignIn(headers, server.url);

  const finish = async (issuer: string) => {
    const response = await raw(
      headers,
      `/connectors/callback?code=baz&state=${state}&iss=${issuer}`
    );

    return [response.status, response.headers.get('location')];
  };

  expect([
    await finish('https://foo.test'),
    await finish(new URL(server.url).origin),
  ]).toEqual([
    [302, '/settings?section=connectors&error=unexpected'],
    [302, '/settings?section=connectors'],
  ]);
});

test('calls that need a new token at the same time share it', async () => {
  const headers = await signInAdmin();

  const server = track(serveProtectedMcp());

  const id = await signInConnector(headers, server.url);

  await call(headers, 'PUT', `/connectors/${id}/trust`, { readOnly: true });

  server.expire();

  script(
    toolCall('tool_search', { query: 'foo' }),
    fauxAssistantMessage(
      [
        fauxToolCall('mcp__foo__read', { value: 'foo' }),
        fauxToolCall('mcp__foo__read', { value: 'foo' }),
      ],
      { stopReason: 'toolUse' }
    ),
    fauxAssistantMessage('baz')
  );

  const chatId = await chat(headers, { content: 'foo' });

  const { connectors } = (await call(headers, 'GET', '/connectors')).body;

  expect({
    outputs: (await toolOutputs(headers, chatId)).slice(1),
    status: connectors[0].status,
  }).toEqual({ outputs: ['read foo', 'read foo'], status: 'connected' });
});

test('a connector that couldn’t renew its sign-in is tried again', async () => {
  const headers = await signInAdmin();

  const server = track(serveProtectedMcp());

  const id = await signInConnector(headers, server.url);

  server.expire();
  server.setDown(true);

  const { body } = await call(headers, 'POST', `/connectors/${id}/reconnect`);

  server.setDown(false);

  await retryConnectors();

  const { connectors } = (await call(headers, 'GET', '/connectors')).body;

  expect([body.connectors[0].status, connectors[0].status]).toEqual([
    'unauthorized',
    'connected',
  ]);
});

test('a connector is tried again after the database fails', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  const [row] = await db
    .select()
    .from(schema.connector)
    .where(eq(schema.connector.id, body.connectors[0].id));

  spyOn(db, 'select').mockImplementationOnce(() => {
    throw new Error('foo');
  });

  const reason = await refreshConnector(row!).catch(String);

  const failed = connectorState(row!.id);

  await retryConnectors();

  expect([reason, failed, connectorState(row!.id).kind]).toEqual([
    'Error: foo',
    { kind: 'error', message: 'Couldn’t connect' },
    'connected',
  ]);
});

test('authorization servers can read Lab’s client metadata without signing in', async () => {
  expect(
    await call(new Headers(), 'GET', '/connectors/client-metadata.json')
  ).toEqual({
    body: {
      client_id: 'http://localhost:3000/api/connectors/client-metadata.json',
      client_name: 'Lab',
      grant_types: ['authorization_code', 'refresh_token'],
      redirect_uris: ['http://localhost:3000/api/connectors/callback'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    status: 200,
  });
});

test('reconnecting while someone signs in does not expire their sign-in', async () => {
  const headers = await signInAdmin();

  const server = track(serveProtectedMcp());

  const { id, state } = await startSignIn(headers, server.url);

  await call(headers, 'POST', `/connectors/${id}/reconnect`);

  const finished = await raw(
    headers,
    `/connectors/callback?code=baz&state=${state}`
  );

  expect([finished.status, finished.headers.get('location')]).toEqual([
    302,
    '/settings?section=connectors',
  ]);
});

test('tools whose names collide are all registered', async () => {
  const headers = await signInAdmin();

  const server = track(serveMcp(['foo.bar', 'foo_bar']));

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: server.url });

  const [owner] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, env.LAB_ADMIN_EMAIL));

  expect(
    registry
      .snapshot()
      .extension(`connectors-${owner?.id}`)
      ?.tools?.map(({ name }) => name)
  ).toEqual([
    'tool_search',
    'mcp__foo__foo_bar',
    'mcp__foo__foo_bar_2',
    'mcp__foo__read',
    'mcp__foo__write',
  ]);
});

test('connectors whose names look alike as tool names stay apart', async () => {
  const headers = await signInAdmin();

  const { id: ownerId } = (await call(headers, 'GET', '/auth/get-session')).body
    .user;

  const url = mcp();

  const [oldest] = await db
    .insert(schema.connector)
    .values({ name: '日本', ownerId, url })
    .returning();

  await refreshConnector(oldest!);

  const add = async (name: string) => {
    const { body, status } = await call(headers, 'POST', '/connectors', {
      name,
      url,
    });

    return status === 201 ? body.connectors.at(-1).id : body.error;
  };

  const tools = () =>
    registry
      .snapshot()
      .extension(`connectors-${ownerId}`)
      ?.tools?.flatMap(({ name }) => (name.endsWith('__read') ? [name] : []))
      .toSorted();

  const [foo, bar, baz] = [
    await add('東京'),
    await add('Connector'),
    await add('東京 Bar'),
  ];

  const qux = await add('大阪 Bar');

  const added = tools();

  const refused = [await add('東京'), await add('connector!')];

  await call(headers, 'DELETE', `/connectors/${oldest?.id}`);
  await call(headers, 'DELETE', `/connectors/${baz}`);
  await call(headers, 'PATCH', `/connectors/${foo}`, { name: '京都' });
  await call(headers, 'PATCH', `/connectors/${bar}`, { name: 'Foo' });

  expect({ added, kept: tools(), refused }).toEqual({
    added: [
      'mcp__connector__read',
      `mcp__connector_${foo}__read`,
      `mcp__connector_${bar}__read`,
      'mcp__bar__read',
      `mcp__bar_${qux}__read`,
    ].toSorted(),
    kept: [
      `mcp__connector_${foo}__read`,
      'mcp__foo__read',
      `mcp__bar_${qux}__read`,
    ].toSorted(),
    refused: [
      'A connector with that name already exists',
      'A connector with that name already exists',
    ],
  });
});

test('renaming or trusting a connector keeps its connection', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  const path = `/connectors/${body.connectors[0].id}`;

  const close = spyOn(Client.prototype, 'close');

  await call(headers, 'PATCH', path, { name: 'Bar' });

  const trusted = await call(headers, 'PUT', `${path}/trust`, {
    readOnly: true,
  });

  script(
    toolCall('tool_search', { query: 'bar' }),
    toolCall('mcp__bar__read', { value: 'qux' }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  expect({
    closed: close.mock.calls.length,
    connectors: trusted.body.connectors,
    output: (await toolOutputs(headers, id)).at(-1),
  }).toEqual({
    closed: 0,
    connectors: [{ ...body.connectors[0], name: 'Bar', trustReadOnly: true }],
    output: 'read qux',
  });
});

test('refreshing a deleted connector does not bring it back', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  const [row] = await db
    .select()
    .from(schema.connector)
    .where(eq(schema.connector.id, body.connectors[0].id));

  await call(headers, 'DELETE', `/connectors/${row?.id}`);

  await refreshConnector(row!);

  expect(
    registry.snapshot().extension(`connectors-${row?.ownerId}`)
  ).toBeUndefined();
});

test('a server that stops answering while connecting fails and can be deleted', async () => {
  const headers = await signInAdmin();

  const stalled = Promise.withResolvers<void>();

  spyOn(Bun, 'sleep').mockReturnValue(stalled.promise);

  const server = track(serveStalledMcp(stalled.resolve));

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: server.url,
  });

  const [{ error, id, status }] = body.connectors;

  expect([
    status,
    error,
    await call(headers, 'DELETE', `/connectors/${id}`),
  ]).toEqual([
    'error',
    'The server took too long to answer',
    { body: { connectors: [] }, status: 200 },
  ]);
});

test('signing in to a server that doesn’t answer fails', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  const { id } = body.connectors[0];

  const silent = Bun.serve({
    fetch: () => new Promise<Response>(() => {}),
    hostname: '127.0.0.1',
    port: 0,
  });

  servers.push({ stop: () => silent.stop(true) });

  await db
    .update(schema.connector)
    .set({ url: silent.url.href })
    .where(eq(schema.connector.id, id));

  spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());

  const response = await raw(headers, `/connectors/${id}/authorize`);

  expect(response.headers.get('location')).toBe(
    '/settings?section=connectors&error=failed'
  );
});

test('a connector that doesn’t answer holds up starting only for a while', async () => {
  const headers = await signInAdmin();

  const server = Bun.serve({
    fetch: () => new Promise<Response>(() => {}),
    hostname: '127.0.0.1',
    port: 0,
  });

  const [owner] = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, env.LAB_ADMIN_EMAIL));

  const [row] = await db
    .insert(schema.connector)
    .values({ name: 'Foo', ownerId: owner!.id, url: server.url.href })
    .returning();

  await startConnectors(10);

  expect(connectorState(row!.id)).toEqual({ kind: 'connecting' });

  await server.stop(true);
  await call(headers, 'DELETE', `/connectors/${row!.id}`);
});
