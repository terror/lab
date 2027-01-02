import { afterEach, expect, mock, spyOn, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import { call, until } from '../../test/client';
import { clearConnectors, track } from '../../test/connectors';
import {
  serveEndlessMcp,
  serveMcp,
  servePingingMcp,
  serveStalledMcp,
} from '../../test/mcp';
import { withoutListening } from './client';
import type { ConnectorState } from './connections';

afterEach(clearConnectors);

test('servers that list too many tools fail to connect', async () => {
  const headers = await signInAdmin();

  const names = Array.from({ length: 500 }, (_, index) => `foo${index}`);

  const servers = { bar: serveMcp(names), foo: serveEndlessMcp() };

  for (const [name, server] of Object.entries(servers)) {
    await call(headers, 'POST', '/connectors', {
      name,
      url: track(server).url,
    });
  }

  const { body } = await call(headers, 'GET', '/connectors');

  expect(
    body.connectors.map(({ state }: { state: ConnectorState }) => state)
  ).toEqual([
    { kind: 'error', message: 'The server lists too many tools' },
    { kind: 'error', message: 'The server lists too many tools' },
  ]);
});

test('a server that floods Lab with pings connects and few are answered', async () => {
  const replied = mock();

  const server = track(servePingingMcp(20, replied));

  const { body } = await call(await signInAdmin(), 'POST', '/connectors', {
    name: 'Foo',
    url: server.url,
  });

  await until('ten replies', () => replied.mock.calls.length >= 10);
  await Bun.sleep(20);

  expect([body.connectors[0].state.kind, replied.mock.calls.length]).toEqual([
    'connected',
    10,
  ]);
});

test('servers aren’t listened to, and a dropped answer resumes after a pause', async () => {
  const sleep = spyOn(Bun, 'sleep').mockResolvedValue();

  const send = withoutListening(async () => new Response('foo'));

  const accept = 'text/event-stream';

  const statuses = await Promise.all(
    [
      new Headers({ accept }),
      new Headers({ accept, 'last-event-id': 'bar' }),
    ].map(async (headers) => (await send('http://baz', { headers })).status)
  );

  expect([statuses, sleep.mock.calls]).toEqual([[405, 200], [[1_000]]]);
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

  const [{ id, state }] = body.connectors;

  expect([state, await call(headers, 'DELETE', `/connectors/${id}`)]).toEqual([
    { kind: 'error', message: 'The server took too long to answer' },
    { body: { connectors: [] }, status: 200 },
  ]);
});
