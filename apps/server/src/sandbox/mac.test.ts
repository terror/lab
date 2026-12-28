import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { assertNever } from '@lab/protocol/assert';
import type { MacRequest } from '@lab/protocol/mac';
import { expect, onTestFinished, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  answered,
  call,
  chat,
  raw,
  stopsQuickly,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import app from '../app';
import { useSandboxProvider } from './active-provider';
import { patience } from './mac';

const mac = {
  ask: false,
  folder: '/foo',
  id: '00000000-0000-4000-8000-000000000000',
  name: 'Bar',
};

async function share(headers: Headers, change: Partial<typeof mac> = {}) {
  return call(headers, 'PATCH', '/computer', { mac: { ...mac, ...change } });
}

function answer(headers: Headers, id: string, reply: object | string) {
  return typeof reply === 'string'
    ? app.request(`/api/computer/mac/requests/${id}/file`, {
        body: reply,
        headers,
        method: 'PUT',
      })
    : raw(headers, `/computer/mac/requests/${id}`, 'POST', reply);
}

async function connect(
  headers: Headers,
  replies: (request: MacRequest) => (object | string)[]
) {
  const response = await raw(
    headers,
    `/computer/mac/requests?device=${mac.id}`
  );

  const reader = response.body?.getReader();

  if (!reader) {
    throw new Error('No stream');
  }

  const seen: object[] = [];

  const ready = Promise.withResolvers<void>();

  const follow = async () => {
    const decoder = new TextDecoder();

    let pending = '';

    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        return;
      }

      pending += decoder.decode(value, { stream: true });

      const events = pending.split('\n\n');

      pending = events.pop() ?? '';

      for (const event of events) {
        ready.resolve();

        const data = /^data: (.+)$/m.exec(event)?.[1];

        if (data) {
          const request = JSON.parse(data) as MacRequest;

          const { id, ...work } = request;

          seen.push(work);

          for (const reply of replies(request)) {
            await answer(headers, id, reply);
          }
        }
      }
    }
  };

  void follow();

  const disconnect = () => reader.cancel();

  onTestFinished(disconnect);

  await ready.promise;

  return { disconnect, seen };
}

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
    before: {
      computer: null,
      mac: { ...mac, connected: false },
      network: 'full',
      provider: null,
    },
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

test('a chat uses the cloud computer and the Mac side by side', async () => {
  const headers = await signIn();

  await share(headers);

  const files = new Map<string, Uint8Array>();

  onTestFinished(() => useSandboxProvider(undefined));

  useSandboxProvider({
    destroy: async () => {},
    inspect: async () => undefined,
    label: 'Foo',
    network: async () => {},
    read: async () => undefined,
    remove: async () => {},
    run: async (_computer, { onOutput }) => {
      onOutput('cloud');

      return { exitCode: 0 };
    },
    stop: async () => {},
    write: async (_computer, path, content) => {
      files.set(path, content);
    },
  });

  const { seen } = await connect(headers, ({ kind }) =>
    kind === 'read'
      ? ['bar']
      : [{ output: [Buffer.from('mac').toString('base64')] }, { exitCode: 0 }]
  );

  const [cloud, onMac] = [{ computer: 'cloud' }, { computer: 'mac' }];

  script(
    toolCall('sandbox_exec', { ...cloud, command: 'foo' }),
    toolCall('sandbox_exec', { ...onMac, command: 'foo' }),
    toolCall('sandbox_exec', { command: 'foo' }),
    toolCall('sandbox_list', {}),
    toolCall('sandbox_read', { ...onMac, path: 'foo' }),
    toolCall('sandbox_write', { ...cloud, content: 'baz', path: '/foo' }),
    fauxAssistantMessage('bob')
  );

  const id = await chat(headers, { content: 'foo' });

  const unclear =
    'The user has two computers. Set computer to cloud or mac to say which one to use.';

  expect({
    files: [...files].map(([path, content]) => [
      path,
      new TextDecoder().decode(content),
    ]),
    outputs: await toolOutputs(headers, id),
    provider: (await call(headers, 'GET', '/computer')).body.provider,
    seen,
  }).toEqual({
    files: [['/foo', 'baz']],
    outputs: [
      'Exit code 0\n\ncloud',
      'Exit code 0\n\nmac',
      unclear,
      unclear,
      'bar\n\n[End of file at character 3.]',
      'Wrote 3 bytes to /foo.',
    ],
    provider: 'Foo',
    seen: [
      { command: 'foo', kind: 'run', timeoutMs: 120_000 },
      { kind: 'read', limit: 5_000_001, path: '/foo/foo' },
    ],
  });
});

test('changes to a Mac wait for the user when they ask to approve them', async () => {
  const headers = await signIn();

  await share(headers, { ask: true });

  const { seen } = await connect(headers, ({ kind }) => {
    if (kind === 'read') {
      return ['bar'];
    }

    return [kind === 'run' ? { exitCode: 0 } : { done: true }];
  });

  const edits = [{ new: 'foo', old: 'bar' }];

  script(
    toolCall('sandbox_exec', { command: 'foo' }, 'run'),
    toolCall('sandbox_write', { content: 'foo', path: 'bar' }, 'write'),
    toolCall('sandbox_edit', { edits, path: 'bar' }, 'edit'),
    toolCall('sandbox_edit', {
      edits: [{ new: 'foo', old: 'qux' }],
      path: 'bar',
    }),
    toolCall('codemode', {
      code: 'return await tools.sandbox_write({ content: "foo", path: "bar" });',
    }),
    fauxAssistantMessage('baz')
  );

  const id = await answered(headers, [
    ['run', 'approved'],
    ['write', 'denied'],
    ['edit', 'approved'],
  ]);

  const outputs = await toolOutputs(headers, id);

  expect({
    details: (await toolDetails(headers, id))
      .slice(0, 3)
      .map((details) => (details as { approval: object }).approval),
    outputs: outputs.slice(0, 3),
    refused: outputs[4]?.includes('Call this tool directly instead.'),
    seen: seen.map((work) => (work as MacRequest).kind),
  }).toEqual({
    details: [
      {
        action: 'Run a command on Bar',
        decision: 'approved',
        summary: ['foo'],
      },
      { action: 'Write bar on Bar', decision: 'denied', summary: ['foo'] },
      {
        action: 'Edit bar on Bar',
        decision: 'approved',
        summary: ['- bar\n+ foo'],
      },
    ],
    outputs: [
      'Exit code 0',
      'The user declined this. Ask what they want instead.',
      'Edited bar, now 3 bytes.',
    ],
    refused: true,
    seen: ['run', 'read', 'read', 'write', 'read'],
  });
});

test('stopping a chat stops its command on the Mac', async () => {
  const headers = await signIn();

  await share(headers);

  const running = Promise.withResolvers<void>();

  const { seen } = await connect(headers, () => {
    running.resolve();

    return [];
  });

  script(toolCall('sandbox_exec', { command: 'foo' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await running.promise;

  await stopsQuickly(headers, body.id);

  expect(seen).toEqual([
    { command: 'foo', kind: 'run', timeoutMs: 120_000 },
    { kind: 'cancel' },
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

  const path = `/computer/mac/requests?device=${mac.id}`;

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
