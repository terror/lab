import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { assertNever } from '@lab/protocol/assert';
import type { MacRequest } from '@lab/protocol/mac';
import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { isDeepStrictEqual } from 'node:util';

import { signIn } from '../../test/auth';
import {
  call,
  chat,
  raw,
  settle,
  stopsQuickly,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { connect, mac, share } from '../../test/mac';
import { script, toolCall } from '../../test/models';
import { chatState } from '../chats/activity';
import { useSandboxProvider } from './active-provider';
import {
  answerMac,
  answerMacFile,
  macTools,
  openMacLink,
  patience,
} from './mac';

test('chats work on the Mac the user picked', async () => {
  const headers = await signIn();

  const shared = await share(headers);

  const [first, second] = [
    Buffer.from('é').subarray(0, 1),
    Buffer.from('é').subarray(1),
  ].map((part) => part.toString('base64'));

  const { seen } = await connect(headers, (request) => {
    switch (request.kind) {
      case 'list':
        return [{ lines: ['foo/'], more: false }];
      case 'read':
        return request.path === '/foo/bar'
          ? ['baz']
          : [{ error: { message: 'qux', missing: request.path === '/qux' } }];
      case 'run':
        return [{ output: [first] }, { output: [second] }, { exitCode: 0 }];
      case 'search':
        return [{ lines: ['foo:1: bar'], more: true }];
      case 'cancel':
        return [];
      case 'write':
        return [{ done: true }];
      default:
        return assertNever(request);
    }
  });

  script(
    toolCall('sandbox_exec', { command: 'foo' }),
    toolCall('sandbox_list', {}),
    toolCall('sandbox_search', { pattern: 'bar' }),
    toolCall('sandbox_search', {}),
    toolCall('sandbox_read', { path: 'bar' }),
    toolCall('sandbox_read', { path: '/qux' }),
    toolCall('sandbox_read', { path: '~/foo' }),
    toolCall('sandbox_edit', {
      edits: [{ new: 'foo', old: 'baz' }],
      path: 'bar',
    }),
    fauxAssistantMessage('bob')
  );

  const id = await chat(headers, { content: 'foo' });

  expect({
    before: shared.body,
    connected: (await call(headers, 'GET', '/computer')).body.mac.connected,
    outputs: await toolOutputs(headers, id),
    seen,
  }).toEqual({
    before: { mac: { ...mac, connected: false }, network: 'ask' },
    connected: true,
    outputs: [
      'Exit code 0\n\né',
      'foo/',
      'foo:1: bar\n\n[There are more matches. Search a smaller folder or a narrower pattern.]',
      'Pass a pattern, a glob, or both.',
      'baz\n\n[End of file at character 3.]',
      'No file at /qux.',
      'qux',
      'Edited bar, now 3 bytes.',
    ],
    seen: [
      { command: 'foo', kind: 'run', timeoutMs: 120_000 },
      { kind: 'list', limit: 500, path: '.' },
      { kind: 'search', limit: 200, path: '.', pattern: 'bar' },
      { kind: 'read', limit: 5_000_001, path: '/foo/bar' },
      { kind: 'read', limit: 5_000_001, path: '/qux' },
      { kind: 'read', limit: 5_000_001, path: '~/foo' },
      { kind: 'read', limit: 5_000_001, path: '/foo/bar' },
      { content: 'Zm9v', kind: 'write', path: '/foo/bar' },
    ],
  });
});

test('each chat works on its own computer', async () => {
  const headers = await signIn();

  await share(headers);

  onTestFinished(() => useSandboxProvider(undefined));

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      onOutput('cloud');

      return { exitCode: 0 };
    },
  });

  await connect(headers, () => [
    { output: [Buffer.from('mac').toString('base64')] },
    { exitCode: 0 },
  ]);

  const run = [
    toolCall('sandbox_exec', { command: 'foo' }),
    fauxAssistantMessage('bar'),
  ];

  script(...run, ...run, ...run);

  const cloud = await chat(headers, { content: 'foo' });

  const onMac = await chat(headers, { computer: 'mac', content: 'foo' });

  const place = async (id: number) =>
    (await call(headers, 'GET', `/conversations/${id}`)).body.computer;

  const before = [await place(cloud), await place(onMac)];

  await call(headers, 'PATCH', `/conversations/${cloud}`, { computer: 'mac' });

  await call(headers, 'POST', `/conversations/${cloud}/messages`, {
    content: 'foo',
  });

  await settle(cloud);

  expect({
    after: await place(cloud),
    before,
    computers: (await toolDetails(headers, cloud)).map(
      (details) => (details as { computer: string }).computer
    ),
    outputs: [
      await toolOutputs(headers, cloud),
      await toolOutputs(headers, onMac),
    ],
    places: (await call(headers, 'GET', '/computer/places')).body,
  }).toEqual({
    after: 'mac',
    before: ['cloud', 'mac'],
    computers: ['cloud', 'mac'],
    outputs: [
      ['Exit code 0\n\ncloud', 'Exit code 0\n\nmac'],
      ['Exit code 0\n\nmac'],
    ],
    places: {
      cloud: true,
      mac: { ...mac, connected: true },
    },
  });
});

test('a Mac that asks its user first is waited for', async () => {
  const headers = await signIn();

  await share(headers, { ask: true });

  const stopped = Promise.withResolvers<void>();

  const { seen } = await connect(headers, (request) => {
    switch (request.kind) {
      case 'cancel':
        stopped.resolve();

        return [];
      case 'run':
        return [{ asking: true }, { asking: false }, { exitCode: 0 }];
      case 'write':
        return request.path === '/foo/bar'
          ? [
              { asking: true },
              { asking: false },
              { error: { message: 'baz', missing: false } },
            ]
          : [{ asking: true }];
      case 'list':
      case 'read':
      case 'search':
        return [];
      default:
        return assertNever(request);
    }
  });

  script(
    toolCall('sandbox_exec', { command: 'foo' }),
    toolCall('sandbox_write', { content: 'foo', path: 'bar' }),
    toolCall('sandbox_write', { content: 'foo', path: 'qux' }, 'foo')
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  const asking = async () => {
    const { calls } = await chatState(body.id);

    return calls.some(({ details }) =>
      isDeepStrictEqual(details, { asking: true, computer: 'mac' })
    );
  };

  while (!(seen.length === 3 && (await asking()))) {
    await Bun.sleep(1);
  }

  await stopsQuickly(headers, body.id);

  await stopped.promise;

  expect({
    outputs: (await toolOutputs(headers, body.id)).slice(0, 2),
    seen: seen.map((work) => (work as MacRequest).kind),
  }).toEqual({
    outputs: ['Exit code 0', 'baz'],
    seen: ['run', 'write', 'write', 'cancel'],
  });
});

test('time spent asking on the Mac is not time the command ran', async () => {
  const headers = await signIn();

  await share(headers, { ask: true });

  await connect(headers, async function* () {
    yield { asking: true };

    await Bun.sleep(1_000);

    yield { asking: false };
    yield { exitCode: 137 };
  });

  script(
    toolCall('sandbox_exec', { command: 'foo', timeout: 1 }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'foo' });

  expect(await toolOutputs(headers, id)).toEqual(['Exit code 137']);
});

test('stopping a chat stops its work on the Mac', async () => {
  const headers = await signIn();

  await share(headers);

  const { seen } = await connect(headers, () => []);

  const kinds = () => seen.map((work) => (work as MacRequest).kind);

  const steps = [
    ['run', toolCall('sandbox_exec', { command: 'foo' })],
    ['list', toolCall('sandbox_list', {})],
    ['search', toolCall('sandbox_search', { pattern: 'foo' })],
    ['read', toolCall('sandbox_read', { path: 'foo' })],
  ] as const;

  for (const [kind, step] of steps) {
    script(step);

    const { body } = await call(headers, 'POST', '/conversations', {
      content: 'foo',
    });

    while (!kinds().includes(kind)) {
      await Bun.sleep(1);
    }

    await stopsQuickly(headers, body.id);
  }

  expect(kinds()).toEqual([
    'run',
    'cancel',
    'list',
    'cancel',
    'search',
    'cancel',
    'read',
    'cancel',
  ]);
});

test('a Mac that is away or goes away is reported', async () => {
  const headers = await signIn();

  await share(headers);

  const wait = patience.ms;

  onTestFinished(() => {
    patience.ms = wait;
  });

  patience.ms = 0;

  const command = toolCall('sandbox_exec', { command: 'foo' });

  script(command, fauxAssistantMessage('bar'));

  const away = await chat(headers, { content: 'foo' });

  const link: { disconnect?: () => Promise<void> } = {};

  Object.assign(
    link,
    await connect(headers, () => {
      void link.disconnect?.();

      return [];
    })
  );

  script(command, fauxAssistantMessage('bar'));

  const gone = await chat(headers, { content: 'foo' });

  expect([
    await toolOutputs(headers, away),
    await toolOutputs(headers, gone),
  ]).toEqual([
    ["The user's Mac, Bar, isn't connected. Ask them to open Lab on it."],
    [
      "The user's Mac disconnected before this finished, so it may have partly run. Check before running it again.",
    ],
  ]);
});

test('only the picked Mac connects, until the user goes back to the cloud', async () => {
  const headers = await signIn();

  const path = `/computer/mac/requests?device=${mac.id}&prompts=true`;

  const before = await raw(headers, path);

  await share(headers);

  const response = await raw(headers, path);

  await call(headers, 'PATCH', '/computer', { mac: null });

  expect({
    after: (await raw(headers, path)).status,
    before: before.status,
    closed: await response.text(),
    mac: (await call(headers, 'GET', '/computer')).body.mac,
  }).toEqual({
    after: 409,
    before: 409,
    closed: 'event: ready\ndata: \n\n',
    mac: null,
  });
});

test('a Mac gets longer to copy a larger file', async () => {
  const release = openMacLink('foo', {
    close: () => {},
    device: mac.id,
    send: ({ id, kind }) => {
      if (kind === 'read') {
        answerMacFile('foo', id, new Uint8Array());
      } else {
        answerMac('foo', id, { done: true });
      }
    },
  });

  onTestFinished(release);

  const timers = spyOn(globalThis, 'setTimeout');

  const { provider } = macTools('foo', mac);

  const computer = { name: 'bar', networkMode: async () => 'ask' as const };

  await provider.read(computer, 'baz', 100_000_000);
  await provider.write(computer, 'baz', new Uint8Array(20_000_000));

  expect(timers.mock.calls.map(([, ms]) => ms)).toEqual(
    expect.arrayContaining([560_000, 160_000])
  );
});

test('an answer that does not fit the request is refused', async () => {
  const release = openMacLink('foo', {
    close: () => {},
    device: mac.id,
    send: ({ id }) => {
      answerMac('foo', id, { exitCode: 0 });
    },
  });

  onTestFinished(release);

  await expect(macTools('foo', mac).list('bar', 1)).rejects.toThrow(
    "The user's Mac gave an answer Lab didn't expect."
  );
});
