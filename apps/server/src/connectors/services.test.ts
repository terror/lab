import { afterEach, expect, spyOn, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import { call, raw } from '../../test/client';
import { clearConnectors, track } from '../../test/connectors';
import { serveProtectedMcp } from '../../test/mcp';
import { env } from '../env';
import * as services from './services';

afterEach(clearConnectors);

function serviceAt(url: string) {
  spyOn(services, 'connectorService').mockImplementation((target) =>
    target === url
      ? {
          about: 'foo',
          clientId: 'bar',
          clientSecret: 'baz',
          issuer: new URL(url).origin,
          name: 'Foo',
          scope: 'qux',
          url,
        }
      : undefined
  );
}

test('only services with a client are offered', async () => {
  const headers = await signInAdmin();

  const offered = async () =>
    (await call(headers, 'GET', '/connectors/services')).body.services;

  const before = await offered();

  env.GITHUB_CLIENT_SECRET = undefined;

  expect([before, await offered()]).toEqual([
    [
      {
        about: 'Code and pull requests',
        name: 'GitHub',
        url: 'https://api.githubcopilot.com/mcp/',
      },
    ],
    [],
  ]);
});

test('a service signs in with its own client and scope', async () => {
  const headers = await signInAdmin();

  const { url } = track(serveProtectedMcp());

  serviceAt(url);

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url,
  });

  const [{ id }] = body.connectors;

  const authorize = await raw(headers, `/connectors/${id}/authorize`);

  const { searchParams } = new URL(authorize.headers.get('location') ?? '');

  const finish = (issuer: string) =>
    raw(
      headers,
      `/connectors/callback?code=foo&state=${searchParams.get('state')}&iss=${issuer}`
    );

  const unexpected = await finish('https://foo.test');

  await finish(new URL(url).origin);

  const [after] = (await call(headers, 'GET', '/connectors')).body.connectors;

  expect({
    parameters: ['client_id', 'scope'].map((name) => searchParams.get(name)),
    status: after.status,
    unexpected: unexpected.headers.get('location'),
  }).toEqual({
    parameters: ['bar', 'qux'],
    status: 'connected',
    unexpected: '/settings?section=connectors&error=unexpected',
  });
});
