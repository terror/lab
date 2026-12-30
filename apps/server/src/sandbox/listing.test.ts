import { fauxAssistantMessage } from '@earendil-works/pi-ai';
import { afterEach, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signIn } from '../../test/auth';
import { call, chat, settle, toolOutputs } from '../../test/client';
import { memoryProvider } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { useSandboxProvider } from './active-provider';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('paths are listed from the chat’s folder and not run by the shell', async () => {
  const headers = await signIn();

  const dir = await mkdtemp(join(tmpdir(), 'lab-'));

  await mkdir(join(dir, 'bar'));

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { command }) => {
      const [found = ''] = command.split(' && ');

      const { exitCode } = await Bun.$`bash -c ${found}`
        .cwd(dir)
        .nothrow()
        .quiet();

      return { exitCode };
    },
  });

  script(
    toolCall('sandbox_list', { path: '$(touch foo)' }),
    toolCall('sandbox_list', { path: 'bar' }),
    toolCall('sandbox_list', { path: join(dir, 'bar') }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'baz' });

  expect({
    outputs: await toolOutputs(headers, id),
    touched: existsSync(join(dir, 'foo')),
  }).toEqual({
    outputs: ['Unable to list $(touch foo).', 'No files.', 'No files.'],
    touched: false,
  });
});

test('a search that can’t be done says so', async () => {
  const headers = await signIn();

  const dir = await mkdtemp(join(tmpdir(), 'lab-'));

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { command, onOutput }) => {
      const { exitCode, stdout } = await Bun.$`bash -c ${command} 2>&1`
        .cwd(dir)
        .nothrow()
        .quiet();

      onOutput(stdout.toString());

      return { exitCode };
    },
  });

  script(
    toolCall('sandbox_search', { glob: '*', path: 'foo' }),
    toolCall('sandbox_search', { pattern: '(' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'baz' });

  expect(await toolOutputs(headers, id)).toEqual([
    'Unable to search foo.',
    'Unable to search for (. Check that it is a valid regular expression.',
  ]);
});

const gnuFind = (await Bun.$`find --version`.nothrow().quiet()).exitCode === 0;

test.skipIf(!gnuFind)(
  'folders are listed without their hidden files',
  async () => {
    const headers = await signIn();

    const dir = await mkdtemp(join(tmpdir(), 'lab-'));

    await Bun.write(join(dir, 'foo'), 'bar');
    await Bun.write(join(dir, '.baz', 'qux'), 'bar');
    await mkdir(join(dir, '.baz', 'bob'), { mode: 0 });
    await symlink('.baz', join(dir, '.bar'));

    useSandboxProvider({
      ...memoryProvider(),
      run: async (_computer, { command, onOutput }) => {
        const { exitCode, stdout } = await Bun.$`bash -c ${command} 2>&1`
          .cwd(dir)
          .nothrow()
          .quiet();

        onOutput(stdout.toString());

        return { exitCode };
      },
    });

    script(
      toolCall('sandbox_list', {}),
      toolCall('sandbox_list', { path: '.bar' }),
      fauxAssistantMessage('foo')
    );

    const id = await chat(headers, { content: 'foo' });

    expect(await toolOutputs(headers, id)).toEqual([
      'foo (3 bytes)',
      'bob/\nqux (3 bytes)',
    ]);
  }
);

const gnuGrep =
  (await Bun.$`echo foo | grep -P foo`.nothrow().quiet()).exitCode === 0;

test.skipIf(!gnuGrep)('files are searched by text and by name', async () => {
  const headers = await signIn();

  const dir = await mkdtemp(join(tmpdir(), 'lab-'));

  await Bun.write(join(dir, 'foo.ts'), 'bar\nfoo');
  await Bun.write(join(dir, 'bar', 'foo.js'), 'foo');
  await Bun.write(join(dir, 'node_modules', 'foo.ts'), 'foo');

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { command, onOutput }) => {
      const { exitCode, stdout } = await Bun.$`bash -c ${command} 2>&1`
        .cwd(dir)
        .nothrow()
        .quiet();

      onOutput(stdout.toString());

      return { exitCode };
    },
  });

  script(
    toolCall('sandbox_search', { path: 'foo.ts', pattern: '^fo+$' }),
    toolCall('sandbox_search', { glob: '*.js', pattern: 'foo' }),
    toolCall('sandbox_search', { glob: 'foo.*' }),
    toolCall('sandbox_search', { pattern: '$(touch qux)' }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  expect({
    outputs: await toolOutputs(headers, id),
    touched: existsSync(join(dir, 'qux')),
  }).toEqual({
    outputs: [
      'foo.ts:2:foo',
      'bar/foo.js:1:foo',
      'bar/foo.js\nfoo.ts',
      'No matches.',
    ],
    touched: false,
  });
});

test('stopping an answer stops its search on the computer', async () => {
  const headers = await signIn();

  const runs = [0, 1].map(() =>
    Promise.withResolvers<AbortSignal | undefined>()
  );

  const waiting = [...runs];

  useSandboxProvider({
    ...memoryProvider(),
    run: (_computer, { signal }) => {
      waiting.shift()?.resolve(signal);

      return new Promise(() => undefined);
    },
  });

  script(
    toolCall('sandbox_list', {}),
    toolCall('sandbox_search', { glob: 'foo' })
  );

  const stopped: (boolean | undefined)[] = [];

  for (const { promise } of runs) {
    const { body } = await call(headers, 'POST', '/conversations', {
      content: 'foo',
    });

    const signal = await promise;

    await call(headers, 'POST', `/conversations/${body.id}/abort`);
    await settle(body.id);

    stopped.push(signal?.aborted);
  }

  expect(stopped).toEqual([true, true]);
});

test('a long folder says when it leaves files out', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      onOutput('f 1 foo\n'.repeat(501));

      return { exitCode: 0 };
    },
  });

  script(toolCall('sandbox_list', {}), fauxAssistantMessage('bar'));

  expect(
    await toolOutputs(headers, await chat(headers, { content: 'baz' }))
  ).toEqual([
    `${'foo (1 bytes)\n'.repeat(500)}\n[Only the first 500 are listed. Pass the path of a folder to list what is in it.]`,
  ]);
});
