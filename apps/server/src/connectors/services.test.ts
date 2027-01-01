import { afterEach, expect, spyOn, test } from 'bun:test';

import { signInAdmin } from '../../test/auth';
import { call, raw } from '../../test/client';
import {
  approveConnector,
  clearConnectors,
  mcp,
  track,
} from '../../test/connectors';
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
          parameters: { access_type: 'offline', prompt: 'consent' },
          scope: 'qux',
          url,
        }
      : undefined
  );
}

test('only services with a client are offered', async () => {
  const headers = await signInAdmin();

  env.GMAIL_CLIENT_SECRET = undefined;

  expect(await call(headers, 'GET', '/connectors/services')).toEqual({
    body: {
      services: [
        {
          about: 'Code and pull requests',
          name: 'GitHub',
          url: 'https://api.githubcopilot.com/mcp/',
        },
      ],
    },
    status: 200,
  });
});

test('one Google client connects every Google service', () => {
  env.GITHUB_CLIENT_ID = undefined;

  expect(services.listServices().map(({ name }) => name)).toEqual([
    'Gmail',
    'Google Calendar',
    'Google Drive',
    'Google Docs',
    'Google Sheets',
    'Google Slides',
    'Google Tasks',
  ]);
});

test('a client that is only half set up is reported', () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {});

  env.GMAIL_CLIENT_SECRET = undefined;

  services.warnOfHalfClients();

  expect(warn.mock.calls).toEqual([
    [
      'GMAIL_CLIENT_ID is set without GMAIL_CLIENT_SECRET, so people can’t connect it.',
    ],
  ]);
});

test('a service that answers anyone still asks for a sign-in', async () => {
  const headers = await signInAdmin();

  const url = mcp();

  serviceAt(url);

  const { body } = await call(headers, 'POST', '/connectors', {
    name: 'Foo',
    url,
  });

  expect(body.connectors[0].state).toEqual({ kind: 'unauthorized' });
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

  const location = new URL(authorize.headers.get('location') ?? '');

  const { searchParams } = location;

  const callback = await approveConnector(location);

  const finish = (issuer: string) => raw(headers, `${callback}&iss=${issuer}`);

  const unexpected = await finish('https://foo.test');

  await finish(new URL(url).origin);

  const [after] = (await call(headers, 'GET', '/connectors')).body.connectors;

  expect({
    parameters: ['access_type', 'client_id', 'prompt', 'scope'].map((name) =>
      searchParams.get(name)
    ),
    state: after.state.kind,
    unexpected: unexpected.headers.get('location'),
  }).toEqual({
    parameters: ['offline', 'bar', 'consent', 'qux'],
    state: 'connected',
    unexpected: '/settings?section=connectors&error=unexpected',
  });
});
