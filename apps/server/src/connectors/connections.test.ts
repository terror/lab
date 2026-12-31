import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { afterEach, expect, onTestFinished, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { idOf, signInAdmin } from '../../test/auth';
import {
  answer,
  answered,
  call,
  chat,
  stopsQuickly,
  toolOutputs,
} from '../../test/client';
import { clearConnectors, mcp, track } from '../../test/connectors';
import { serveBrokenMcp, serveExpiringMcp, serveMcp } from '../../test/mcp';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { registry } from '../core/registry';
import * as reports from '../core/report';
import { FIRST_WORKSPACE } from '../core/workspaces';
import {
  type ConnectorState,
  connectorState,
  refreshConnector,
  removeConnector,
  retryConnectors,
  startConnectors,
} from './connections';

afterEach(clearConnectors);

test('connectors keep being tried again when one breaks at startup', async () => {
  const headers = await signInAdmin();

  const ownerId = await idOf(headers);

  const connector = {
    name: 'Foo',
    ownerId,
    url: mcp(),
    workspaceId: FIRST_WORKSPACE,
  };

  await db.insert(schema.connector).values([connector, connector]);

  const reported = spyOn(reports, 'report').mockReturnValue(undefined);

  const timers = [
    spyOn(globalThis, 'setTimeout'),
    spyOn(globalThis, 'setInterval'),
  ];

  onTestFinished(await startConnectors(1_000));

  const delays = timers.map(({ mock }) => mock.calls.map(([, delay]) => delay));

  for (const timer of timers) {
    timer.mockRestore();
  }

  expect({ delays, reported: reported.mock.calls }).toEqual({
    delays: [
      expect.arrayContaining([20_000]),
      expect.arrayContaining([300_000]),
    ],
    reported: [
      [
        expect.objectContaining({
          message: expect.stringContaining('two tools named mcp__foo__read'),
        }),
      ],
    ],
  });
});

test('connectors connect later when the database fails as Lab starts', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  const [{ id }] = body.connectors;

  await removeConnector(id);

  const reported = spyOn(reports, 'report').mockReturnValue(undefined);

  const interval = spyOn(globalThis, 'setInterval');

  spyOn(db, 'select').mockImplementationOnce(() => {
    throw new Error('foo');
  });

  onTestFinished(await startConnectors(1_000));

  const failed = connectorState(id);

  await retryConnectors();

  expect({
    connected: connectorState(id).kind,
    failed,
    interval: interval.mock.calls.map(([, delay]) => delay),
    reported: reported.mock.calls,
  }).toEqual({
    connected: 'connected',
    failed: { kind: 'connecting' },
    interval: [300_000],
    reported: [[new Error('foo')]],
  });
});

test('unreachable connectors report why', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: 'http://127.0.0.1:1/mcp',
  });

  expect(body.connectors[0].state).toEqual({
    kind: 'error',
    message:
      'ECONNREFUSED: Unable to connect. Is the computer able to access the url?',
  });
});

test('a long error from a server is cut short', async () => {
  const { url } = track(serveBrokenMcp('foo'.repeat(1000)));

  const { body } = await call(await signInAdmin(), 'POST', '/connectors', {
    name: 'Foo',
    url,
  });

  expect(body.connectors[0].state.message).toBe(
    `Streamable HTTP error: Error POSTing to endpoint: ${'foo'.repeat(1000)}`.slice(
      0,
      300
    )
  );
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

  const ownerId = await idOf(headers);

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: 'http://127.0.0.1:1/mcp',
  });

  const [{ id, state }] = body.connectors;

  await db
    .update(schema.connector)
    .set({ url: server.url })
    .where(eq(schema.connector.ownerId, ownerId));

  await retryConnectors();

  const { connectors } = (await call(headers, 'GET', '/connectors')).body;

  expect([
    state.kind,
    connectors.map((connector: { id: number; state: ConnectorState }) => [
      connector.id,
      connector.state.kind,
    ]),
  ]).toEqual(['error', [[id, 'connected']]]);
});

test('connector tools get five minutes to answer', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  await call(headers, 'PUT', `/connectors/${body.connectors[0].id}/tools`, {
    choices: { read: 'allow' },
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

test('renaming a connector or choosing its tools keeps its connection', async () => {
  const headers = await signInAdmin();

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url: mcp(),
  });

  const path = `/connectors/${body.connectors[0].id}`;

  const close = spyOn(Client.prototype, 'close');

  await call(headers, 'PATCH', path, { name: 'Bar' });

  const trusted = await call(headers, 'PUT', `${path}/tools`, {
    choices: { read: 'allow' },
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
    connectors: [
      {
        ...body.connectors[0],
        name: 'Bar',
        state: {
          kind: 'connected',
          tools: [
            {
              choice: 'allow',
              description: 'bar',
              name: 'read',
              readOnly: true,
            },
            {
              choice: 'ask',
              description: 'baz',
              name: 'write',
              readOnly: false,
            },
          ],
        },
      },
    ],
    output: 'read qux',
  });
});

test('connectors keep their order when one connects again', async () => {
  const headers = await signInAdmin();

  await call(headers, 'POST', '/connectors', { name: 'Foo', url: mcp() });
  await call(headers, 'POST', '/connectors', { name: 'Bar', url: mcp() });

  const [row] = await db
    .select()
    .from(schema.connector)
    .where(eq(schema.connector.name, 'Foo'));

  await refreshConnector(row!);

  expect(
    registry
      .snapshot()
      .extension(`connectors-${row?.ownerId}`)
      ?.sections?.map(({ key }) => key)
  ).toEqual(['connector-foo', 'connector-bar']);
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

test('a connector that doesn’t answer holds up starting only for a while', async () => {
  const headers = await signInAdmin();

  const server = Bun.serve({
    fetch: () => new Promise<Response>(() => {}),
    hostname: '127.0.0.1',
    port: 0,
  });

  const [row] = await db
    .insert(schema.connector)
    .values({
      name: 'Foo',
      ownerId: await idOf(headers),
      url: server.url.href,
      workspaceId: FIRST_WORKSPACE,
    })
    .returning();

  onTestFinished(await startConnectors(10));

  expect(connectorState(row!.id)).toEqual({ kind: 'connecting' });

  await server.stop(true);
  await call(headers, 'DELETE', `/connectors/${row!.id}`);
});
