import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import { afterEach, expect, test } from 'bun:test';

import { signIn, signInAdmin } from '../../test/auth';
import { call, chat, saying } from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { mac, share } from '../../test/mac';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { env } from '../env';
import { useSandboxProvider } from './active-provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('the computer can be stopped, reset, and cleaned up from the trash', async () => {
  const headers = await signIn();

  const provider = memoryProvider();

  useSandboxProvider(provider);

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const cloud = async () =>
    (await call(headers, 'GET', '/computer/cloud')).body.computer;

  const running = await cloud();

  const network = await call(headers, 'PATCH', '/computer', {
    network: 'none',
  });

  await call(headers, 'POST', '/computer/stop');

  const stopped = await cloud();

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);
  await Bun.sleep(10);

  const files = [...provider.files.keys()];

  await call(headers, 'DELETE', '/computer');

  const reset = await cloud();

  const applied = [...provider.networks];

  await call(headers, 'PATCH', '/computer', { network: 'any' });

  expect({
    applied,
    files,
    network: network.body.network,
    reset,
    running,
    stopped,
  }).toEqual({
    applied: ['ask', 'none'],
    files: [],
    network: 'none',
    reset: null,
    running: { createdAt: '2026-01-01T00:00:00.000Z', state: 'running' },
    stopped: { createdAt: '2026-01-01T00:00:00.000Z', state: 'stopped' },
  });
});

test('commands stop and reset the computer once there is one', async () => {
  const headers = await signIn();

  useSandboxProvider(memoryProvider());

  const say = saying(headers);

  const stop = async () =>
    say('setting_stop_computer', 'POST', '/computer/stop');

  const reset = async () =>
    say('setting_reset_computer', 'DELETE', '/computer');

  const early = [await stop(), await reset()];

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  await chat(headers, { content: 'foo' });

  expect([...early, await stop(), await reset(), await reset()]).toEqual([
    '{"error":"Lab has no computer yet"}',
    '{"error":"Lab has no computer yet"}',
    'Stopped the computer',
    'Reset the computer',
    '{"error":"Lab has no computer yet"}',
  ]);
});

test('suspending someone stops their computer', async () => {
  const headers = await signIn({ email: 'foo@corge.com', emailVerified: true });

  const provider = memoryProvider();

  useSandboxProvider(provider);

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  await chat(headers, { content: 'foo' });

  const admin = await signInAdmin();

  const { body } = await call(admin, 'GET', '/people');

  const { id } = body.people.find(
    ({ email }: { email: string }) => email === 'foo@corge.com'
  );

  await call(admin, 'PATCH', `/people/${id}`, { suspended: true });
  await call(admin, 'PATCH', `/people/${id}`, { suspended: false });

  await db.delete(schema.workspaceMember);

  expect([...provider.computers.values()]).toEqual(['stopped']);
});

test('settings and a shared Mac work while the cloud computer cannot be reached', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    inspect: async () => {
      throw new Error('foo');
    },
  });

  expect({
    cloud: (await call(headers, 'GET', '/computer/cloud')).status,
    saved: await share(headers),
    settings: await call(headers, 'GET', '/computer'),
  }).toEqual({
    cloud: 500,
    saved: {
      body: { mac: { ...mac, connected: false }, network: 'ask' },
      status: 200,
    },
    settings: {
      body: {
        mac: { ...mac, connected: false },
        network: 'ask',
        provider: 'Foo',
      },
      status: 200,
    },
  });
});

async function computerProvider(headers: Headers) {
  return (await call(headers, 'GET', '/computer')).body.provider;
}

test('only the admin gets a computer unless everyone is allowed', async () => {
  useSandboxProvider(memoryProvider());

  env.LAB_COMPUTER_USERS = 'admin';

  expect({
    admin: await computerProvider(await signInAdmin()),
    user: await computerProvider(await signIn()),
  }).toEqual({ admin: 'Foo', user: null });
});

test('a computer is cleaned up after its user loses access to it', async () => {
  const headers = await signIn();

  const provider = memoryProvider();

  useSandboxProvider(provider);

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  env.LAB_COMPUTER_USERS = 'admin';

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);

  const files = [...provider.files.keys()];

  await call(headers, 'DELETE', '/profile');

  expect({ computers: [...provider.computers.keys()], files }).toEqual({
    computers: [],
    files: [],
  });
});

test('a chat or account whose computer cannot be cleaned up is kept', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    destroy: async () => {
      throw new Error('foo');
    },
    remove: async () => {
      throw new Error('foo');
    },
  });

  const id = await chat(headers, { content: 'bar' });

  await call(headers, 'DELETE', `/conversations/${id}`);

  const purged = await call(headers, 'DELETE', `/trash/conversation/${id}`);

  const deleted = await call(headers, 'DELETE', '/profile');

  const trash = await call(headers, 'GET', '/trash');

  expect({
    deleted,
    purged,
    trash: trash.body.items?.map((item: { id: number }) => item.id),
  }).toEqual({
    deleted: {
      body: { error: 'Couldn’t finish that. Try again.' },
      status: 500,
    },
    purged: {
      body: { error: 'Couldn’t finish that. Try again.' },
      status: 500,
    },
    trash: [id],
  });
});
