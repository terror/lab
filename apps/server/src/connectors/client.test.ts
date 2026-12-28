import { afterEach, expect, spyOn, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import { call } from '../../test/client';
import { clearConnectors, track } from '../../test/connectors';
import { serveEndlessMcp, serveStalledMcp } from '../../test/mcp';

afterEach(clearConnectors);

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
