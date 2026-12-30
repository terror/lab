import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { readDetails } from '@lab/protocol/details';
import type { MacRequest } from '@lab/protocol/mac';
import { afterEach, expect, onTestFinished, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  answer,
  answered,
  call,
  chat,
  stopsQuickly,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { connect, share } from '../../test/mac';
import { script, toolCall } from '../../test/models';
import app from '../app';
import { chatState } from '../chats/activity';
import { useSandboxProvider } from './active-provider';
import { patience } from './mac';

afterEach(() => {
  useSandboxProvider(undefined);
});

function useCloud() {
  const provider = memoryProvider();

  useSandboxProvider({
    ...provider,
    read: async (_computer, path) =>
      provider.files.get(path.replace(/^chats\/\d+\//, '')),
  });

  return provider;
}

const move = (args: object) =>
  toolCall('computer_move', { reason: 'foo', to: 'mac', ...args }, 'foo');

const gate = () => ({
  reached: Promise.withResolvers<void>(),
  stopped: Promise.withResolvers<void>(),
});

test('a chat moves with the files it names once the user approves', async () => {
  const headers = await signIn();

  await share(headers);

  const { files } = useCloud();

  for (const name of ['bar/new', 'same', 'taken']) {
    files.set(name, Buffer.from('foo'));
  }

  const { seen } = await connect(headers, (request) => {
    if (request.kind === 'write') {
      return [{ done: true }];
    }

    const found = new Map([
      ['/foo/same', 'foo'],
      ['/foo/taken', 'bar'],
    ]).get((request as Extract<MacRequest, { kind: 'read' }>).path);

    return [found ?? { error: { message: 'baz', missing: true } }];
  });

  script(
    move({ files: ['bar/new', 'same', 'taken'] }),
    fauxAssistantMessage('bar')
  );

  const id = await answered(headers, [['foo', 'approved']]);

  expect({
    computer: (await call(headers, 'GET', `/conversations/${id}`)).body
      .computer,
    details: await toolDetails(headers, id),
    outputs: await toolOutputs(headers, id),
    written: seen.filter((work) => (work as MacRequest).kind === 'write'),
  }).toEqual({
    computer: 'mac',
    details: [
      {
        approval: {
          action: 'Move this chat to your Mac',
          decision: 'approved',
          summary: [
            'foo',
            'Works in /foo on Bar',
            'Copies bar/new, same, taken',
          ],
        },
        computer: 'mac',
        files: ['bar/new', 'same'],
        moved: true,
      },
    ],
    outputs: [
      "This chat now works on the user's Mac. Copied to the working directory: bar/new, same. Not copied, because a different file is already there: taken.",
    ],
    written: [{ content: 'Zm9v', kind: 'write', path: '/foo/bar/new' }],
  });
});

test('a chat stays where it is unless the move can happen', async () => {
  const headers = await signIn();

  await share(headers);

  useCloud();

  const wait = patience.ms;

  onTestFinished(() => {
    patience.ms = wait;
  });

  patience.ms = 0;

  script(move({ to: 'cloud' }), move({}), fauxAssistantMessage('bar'));

  const away = await chat(headers, { content: 'foo' });

  await connect(headers, () => []);

  script(move({}), fauxAssistantMessage('bar'));

  const declined = await answered(headers, [['foo', 'denied']]);

  expect({
    computer: (await call(headers, 'GET', `/conversations/${declined}`)).body
      .computer,
    outputs: [
      await toolOutputs(headers, away),
      await toolOutputs(headers, declined),
    ],
  }).toEqual({
    computer: 'cloud',
    outputs: [
      [
        'This chat already works on the cloud computer.',
        "The user's Mac, Bar, isn't connected. Ask them to open Lab on it.",
      ],
      ['The user declined, so this chat stays where it is.'],
    ],
  });
});

test('a move still shows what you approved while your Mac asks', async () => {
  const headers = await signIn();

  await share(headers, { ask: true });

  useCloud().files.set('bar', Buffer.from('foo'));

  await connect(headers, ({ kind }) =>
    kind === 'write'
      ? [{ asking: true }]
      : [{ error: { message: 'baz', missing: true } }]
  );

  script(move({ files: ['bar'] }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'foo',
  });

  await answer(headers, body.id, 'foo', 'approved');

  const shown = async () =>
    (await chatState(body.id)).calls.find(
      ({ details }) => readDetails('computer_move', details)?.asking
    )?.details;

  while (!(await shown())) {
    await Bun.sleep(1);
  }

  const details = await shown();

  await stopsQuickly(headers, body.id);

  expect(details).toEqual({
    approval: {
      action: 'Move this chat to your Mac',
      decision: 'approved',
      summary: ['foo', 'Works in /foo on Bar', 'Copies bar'],
    },
    asking: true,
    computer: 'mac',
  });
});

test('a move stopped while the Mac reads a file changes nothing', async () => {
  const headers = await signIn();

  await share(headers);

  const { files } = useCloud();

  const reading = Promise.withResolvers<string>();

  const { seen } = await connect(headers, ({ id, kind }) => {
    if (kind === 'read') {
      reading.resolve(id);
    }

    return [];
  });

  script(move({ files: ['bar'], to: 'cloud' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    computer: 'mac',
    content: 'foo',
  });

  await answer(headers, body.id, 'foo', 'approved');

  const request = await reading.promise;

  await stopsQuickly(headers, body.id);

  await app.request(`/api/computer/mac/requests/${request}/file`, {
    body: 'baz',
    headers,
    method: 'PUT',
  });

  await Bun.sleep(100);

  expect({
    computer: (await call(headers, 'GET', `/conversations/${body.id}`)).body
      .computer,
    files: [...files.values()],
    seen: seen.map((work) => (work as MacRequest).kind),
  }).toEqual({ computer: 'mac', files: [], seen: ['read', 'cancel'] });
});

test('a move stopped on the cloud computer goes no further', async () => {
  const headers = await signIn();

  await share(headers);

  await connect(headers, () => ['foo']);

  const steps = ['read', 'write'] as const;

  const gates = { read: gate(), write: gate() };

  const pass = async (step: (typeof steps)[number], path: string) => {
    if (path.endsWith(step)) {
      gates[step].reached.resolve();

      await gates[step].stopped.promise;
    }
  };

  const provider = memoryProvider();

  useSandboxProvider({
    ...provider,
    read: async (computer, path, limit) => {
      await pass('read', path);

      return provider.read(computer, path, limit);
    },
    write: async (computer, path, content) => {
      await pass('write', path);

      return provider.write(computer, path, content);
    },
  });

  const computers: unknown[] = [];

  for (const step of steps) {
    script(move({ files: [step], to: 'cloud' }));

    const { body } = await call(headers, 'POST', '/conversations', {
      computer: 'mac',
      content: 'foo',
    });

    await answer(headers, body.id, 'foo', 'approved');

    await gates[step].reached.promise;

    await stopsQuickly(headers, body.id);

    gates[step].stopped.resolve();

    await Bun.sleep(100);

    computers.push(
      (await call(headers, 'GET', `/conversations/${body.id}`)).body.computer
    );
  }

  expect({
    computers,
    files: [...provider.files.keys()].map((path) => path.split('/').at(-1)),
  }).toEqual({ computers: ['mac', 'mac'], files: ['write'] });
});
