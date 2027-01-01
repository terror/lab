import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import {
  call,
  chat,
  ran,
  stopsQuickly,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { useSandboxProvider } from './active-provider';

test('part of a file is changed only when every edit fits', async () => {
  const headers = await signIn();

  const provider = memoryProvider();

  provider.read = async (_computer, path) =>
    provider.files.get(path.split('/').at(-1) ?? '');

  provider.write = async (_computer, path, content) => {
    provider.files.set(path.split('/').at(-1) ?? '', content);
  };

  provider.files.set('foo', Buffer.from('\uFEFFfoo bar bar'));
  provider.files.set('binary', new Uint8Array([0, 1, 2]));
  provider.files.set('large', new Uint8Array(5_000_001));

  useSandboxProvider(provider);

  const cases: [string, { all?: boolean; new: string; old: string }[]][] = [
    [
      'foo',
      [
        { new: '$&', old: 'foo' },
        { all: true, new: 'baz', old: 'bar' },
      ],
    ],
    [
      'foo',
      [
        { new: 'qux', old: '$&' },
        { new: 'qux', old: 'baz' },
      ],
    ],
    ['foo', [{ all: true, new: 'qux', old: 'bar' }]],
    [
      'foo',
      [
        { all: true, new: 'b'.repeat(1_000_000), old: 'baz' },
        { all: true, new: 'bbbb', old: 'b' },
      ],
    ],
    ['missing', [{ new: 'bar', old: 'foo' }]],
    ['binary', [{ new: 'bar', old: 'foo' }]],
    ['large', [{ new: 'bar', old: 'foo' }]],
  ];

  script(
    ...cases.map(([path, edits]) => toolCall('sandbox_edit', { edits, path })),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  expect({
    content: Buffer.from(provider.files.get('foo') ?? []).toString(),
    details: (await toolDetails(headers, id))[0],
    outputs: await toolOutputs(headers, id),
  }).toEqual({
    content: '\uFEFF$& baz baz',
    details: { computer: 'cloud', path: 'foo', size: 13 },
    outputs: [
      'Edited foo, now 13 bytes.',
      'Edit 2 must match exactly once, but its old text matches 2 times.',
      'Edit 1 must match at least once, but its old text matches 0 times.',
      'Edit 2 makes the text longer than 5000000 characters.',
      'No file at missing.',
      'binary is a binary file of 3 bytes. Save it to the library with sandbox_save to share it.',
      'large is over 5000000 bytes, too large to read. Look at parts of it with sandbox_exec, for example with head or grep.',
    ],
  });
});

test('edits made at once to the same file all land', async () => {
  const headers = await signIn();

  const provider = memoryProvider();

  useSandboxProvider({
    ...provider,
    read: async (_computer, path) => {
      const content = provider.files.get(path);

      await Bun.sleep(20);

      return content;
    },
  });

  await ran(
    headers,
    `await tools.sandbox_write({ content: 'foo bar', path: 'baz' });
    await Promise.all([
      tools.sandbox_edit({ edits: [{ new: 'qux', old: 'foo' }], path: 'baz' }),
      tools.sandbox_edit({ edits: [{ new: 'bob', old: 'bar' }], path: './baz' }),
    ]);`
  );

  expect(
    [...provider.files.values()].map((content) =>
      Buffer.from(content).toString()
    )
  ).toEqual(['qux bob']);
});

test('a change still waiting for its file when the answer stops is not made', async () => {
  const headers = await signIn();

  const writing = Promise.withResolvers<void>();

  const written = Promise.withResolvers<void>();

  const contents: string[] = [];

  useSandboxProvider({
    ...memoryProvider(),
    write: async (_computer, _path, content) => {
      contents.push(Buffer.from(content).toString());
      writing.resolve();

      await written.promise;
    },
  });

  script(
    toolCall('codemode', {
      code: `await Promise.all([
        tools.sandbox_write({ content: 'foo', path: 'bar' }),
        tools.sandbox_write({ content: 'foo', path: 'bar' }),
      ]);`,
    })
  );

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'baz',
  });

  await writing.promise;

  await Bun.sleep(100);

  await stopsQuickly(headers, body.id);

  written.resolve();

  await Bun.sleep(100);

  expect(contents).toEqual(['foo']);
});
