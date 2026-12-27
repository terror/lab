import {
  type FauxResponseFactory,
  fauxAssistantMessage,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import { schema } from '@lab/db';
import type { NetworkMode } from '@lab/harness';
import { APIError, Sandbox } from '@vercel/sandbox';
import { afterEach, expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signIn, signInAdmin } from '../../test/auth';
import {
  call,
  chat,
  settle,
  stopsQuickly,
  toolDetails,
  toolOutputs,
} from '../../test/client';
import { script, toolCall } from '../../test/models';
import { db } from '../core/db';
import { env } from '../env';
import { credentials } from '../models/credentials';
import type { SandboxProvider } from './provider';
import { useSandboxProvider } from './service';
import { readUpTo, vercel } from './vercel';

afterEach(() => {
  useSandboxProvider(undefined);
});

test('commands run on the user computer in the chat directory', async () => {
  const headers = await signIn();

  const runs: [string, string, string][] = [];

  const provider: SandboxProvider = {
    ...memoryProvider(),
    run: async ({ name }, { command, cwd, onOutput }) => {
      runs.push([name.slice(0, 4), cwd.split('/')[0] ?? '', command]);

      onOutput('foo\n');
      onOutput('bar\n');

      return { exitCode: command === 'false' ? 1 : 0 };
    },
  };

  script(
    toolCall('sandbox_exec', { command: 'echo foo' }),
    fauxAssistantMessage('baz')
  );

  const missing = await chat(headers, { content: 'foo' });

  useSandboxProvider(provider);

  script(
    toolCall('sandbox_exec', { command: 'echo foo' }),
    toolCall('sandbox_exec', { command: 'false' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const details = (await toolDetails(headers, id)).map(
    (detail) => (detail as { exitCode: number }).exitCode
  );

  expect({
    details,
    missing: await toolOutputs(headers, missing),
    outputs: await toolOutputs(headers, id),
    runs,
  }).toEqual({
    details: [0, 1],
    missing: ["The user's computer isn't set up."],
    outputs: ['Exit code 0\n\nfoo\nbar\n', 'Exit code 1\n\nfoo\nbar\n'],
    runs: [
      ['lab-', 'chats', 'echo foo'],
      ['lab-', 'chats', 'false'],
    ],
  });
});

test('long tool output is shown in pages the agent can keep reading', async () => {
  const headers = await signIn();

  const output = 'a\n'.repeat(70_000);

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      onOutput(output);

      return { exitCode: 0 };
    },
  });

  script(
    toolCall('sandbox_exec', { command: 'foo' }, 'bar'),
    toolCall('tool_output_read', { call_id: 'bar', offset: 100_000 }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'qux' });

  const text = `Exit code 0\n\n${output}`;

  expect(await toolOutputs(headers, id)).toEqual([
    `${text.slice(0, 100_000)}\n\n[Showing characters 0–100000 of ${text.length}. Call tool_output_read with call_id "bar" and offset 100000 to read more.]`,
    `${text.slice(100_000)}\n\n[End of output at character ${text.length}.]`,
  ]);
});

test('long output from many tools at once shares the room a model has', async () => {
  const headers = await signIn();

  const output = 'a'.repeat(70_000);

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      onOutput(output);

      return { exitCode: 0 };
    },
  });

  script(
    fauxAssistantMessage(
      ['bar', 'baz', 'bob', 'qux'].map((id) =>
        fauxToolCall('sandbox_exec', { command: 'foo' }, { id })
      ),
      { stopReason: 'toolUse' }
    ),
    toolCall('tool_output_read', { call_id: 'qux', offset: 53_333 }),
    fauxAssistantMessage('foo')
  );

  const id = await chat(headers, { content: 'foo' });

  const text = `Exit code 0\n\n${output}`;

  expect((await toolOutputs(headers, id)).toSorted()).toEqual([
    ...['bar', 'baz', 'bob', 'qux'].map(
      (callId) =>
        `${text.slice(0, 53_333)}\n\n[Showing characters 0–53333 of ${text.length}. Call tool_output_read with call_id "${callId}" and offset 53333 to read more.]`
    ),
    `${text.slice(53_333)}\n\n[End of output at character ${text.length}.]`,
  ]);
});

test('command output past four million characters is cut', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    run: async (_computer, { onOutput }) => {
      for (let chunk = 0; chunk < 5; chunk += 1) {
        onOutput('a'.repeat(1_000_000));
      }

      return { exitCode: 0 };
    },
  });

  script(
    toolCall('sandbox_exec', { command: 'foo' }, 'bar'),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'qux' });

  const text = `Exit code 0\n\n${'a'.repeat(4_000_000)}\n\n[Output cut at 4000000 characters.]`;

  expect(await toolOutputs(headers, id)).toEqual([
    `${text.slice(0, 100_000)}\n\n[Showing characters 0–100000 of ${text.length}. Call tool_output_read with call_id "bar" and offset 100000 to read more.]`,
  ]);
});

function memoryProvider(): SandboxProvider & {
  computers: Map<string, string>;
  files: Map<string, Uint8Array>;
  networks: string[];
} {
  const networks: string[] = [];

  const files = new Map<string, Uint8Array>();

  const computers = new Map<string, string>();

  return {
    computers,
    destroy: async (computer) => {
      computers.delete(computer);
      files.clear();
    },
    files,
    inspect: async (computer) => {
      const state = computers.get(computer);

      return state === 'running' || state === 'stopped'
        ? { createdAt: '2026-01-01T00:00:00.000Z', state }
        : undefined;
    },
    label: 'Foo',
    network: async ({ networkMode }) => {
      networks.push(await networkMode());
    },
    networks,
    read: async (_computer, path) => files.get(path),
    remove: async (_computer, path) => {
      for (const key of files.keys()) {
        if (key.startsWith(`${path}/`)) {
          files.delete(key);
        }
      }
    },
    run: async ({ name }, { command, onOutput }) => {
      computers.set(name, 'running');

      if (command.includes('find ')) {
        onOutput(
          [...files]
            .map(
              ([path, content]) =>
                `f ${content.byteLength} ${path.split('/').slice(2).join('/')}\n`
            )
            .join('')
        );
      }

      return { exitCode: 0 };
    },
    stop: async (computer) => {
      computers.set(computer, 'stopped');
    },
    write: async ({ name }, path, content) => {
      computers.set(name, 'running');
      files.set(path, content);
    },
  };
}

test('stopping a chat does not wait for a computer that is stuck', async () => {
  const headers = await signIn();

  const stuck = Promise.withResolvers<undefined>();

  const waiting = [0, 1, 2].map(() => Promise.withResolvers<void>());

  useSandboxProvider({
    ...memoryProvider(),
    read: () => {
      waiting.shift()?.resolve();

      return stuck.promise;
    },
  });

  const read = toolCall('sandbox_read', { path: 'foo' });

  const stops = async (
    tool: string,
    ...steps: ReturnType<typeof toolCall>[]
  ) => {
    const [next] = waiting;

    script(...steps);

    const { body } = await call(headers, 'POST', '/conversations', {
      content: 'foo',
    });

    await next?.promise;

    await stopsQuickly(headers, body.id);

    expect(await toolOutputs(headers, body.id)).toEqual([
      `<harness>\n[error] Tool ${tool} was aborted\n</harness>`,
    ]);
  };

  await stops('sandbox_read', read);

  await stops(
    'codemode',
    toolCall('codemode', {
      code: 'return await tools.sandbox_read({ path: "foo" });',
    })
  );

  await stops(
    'delegate',
    toolCall('delegate', { tasks: [{ prompt: 'foo', title: 'bar' }] }),
    read
  );

  stuck.reject(new Error('bar'));

  await settle();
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

test('files move between the computer and the library', async () => {
  const headers = await signIn();

  useSandboxProvider(memoryProvider());

  script(
    toolCall('sandbox_write', { content: 'foo', path: 'bar.txt' }),
    toolCall('sandbox_read', { path: 'bar.txt' }),
    toolCall('sandbox_list', {}),
    toolCall('sandbox_save', { path: 'bar.txt' }),
    fauxAssistantMessage('baz')
  );

  const id = await chat(headers, { content: 'foo' });

  const { body } = await call(headers, 'GET', '/library');

  const [saved] = body.items as { id: number; name: string; preview: string }[];

  script(
    toolCall('sandbox_upload', { libraryId: saved?.id ?? 0, path: 'qux.txt' }),
    toolCall('sandbox_read', { path: 'qux.txt' }),
    fauxAssistantMessage('baz')
  );

  const copied = await chat(headers, { content: 'foo' });

  expect({
    copied: await toolOutputs(headers, copied),
    library: saved && [saved.name, saved.preview],
    outputs: await toolOutputs(headers, id),
  }).toEqual({
    copied: [
      `Copied library file ${saved?.id} to qux.txt.`,
      'foo\n\n[End of file at character 3.]',
    ],
    library: ['bar.txt', 'foo'],
    outputs: [
      'Wrote 3 bytes to bar.txt.',
      'foo\n\n[End of file at character 3.]',
      'bar.txt (3 bytes)',
      'Saved bar.txt (3 bytes) to the library.',
    ],
  });
});

test('a picture saved with another name stays a picture', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    read: async () => new Uint8Array([0, 1, 2]),
  });

  script(
    toolCall('sandbox_save', { name: 'bar', path: 'foo.png' }),
    fauxAssistantMessage('baz')
  );

  await chat(headers, { content: 'baz' });

  const { body } = await call(headers, 'GET', '/library');

  expect([body.items[0].name, body.items[0].mimeType]).toEqual([
    'bar',
    'image/png',
  ]);
});

test('a binary file saved to the library is named as one when read', async () => {
  const headers = await signIn();

  useSandboxProvider({
    ...memoryProvider(),
    read: async () => new Uint8Array([0, 1, 2]),
  });

  script(
    toolCall('sandbox_save', { path: 'foo.zip' }),
    fauxAssistantMessage('bar')
  );

  await chat(headers, { content: 'bar' });

  const { body } = await call(headers, 'GET', '/library');

  script(
    toolCall('library_read', { id: body.items[0].id }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'bar' });

  expect(await toolOutputs(headers, id)).toEqual([
    'foo.zip is a binary file of 3 bytes. Copy it to the computer with sandbox_upload to look inside.',
  ]);
});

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
    details: { path: 'foo', size: 13 },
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

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

function shownImages(seen: string[]): FauxResponseFactory {
  return ({ messages }) => {
    const parts = messages.flatMap((message) =>
      message.role === 'toolResult' ? message.content : []
    );

    seen.push(
      ...parts.flatMap((part) =>
        part.type === 'image' ? [`${part.mimeType} ${part.data}`] : []
      )
    );

    return fauxAssistantMessage('baz');
  };
}

test('pictures on the computer are shown to the agent', async () => {
  const headers = await signIn();

  const huge = Buffer.from(png);

  huge.writeUInt32BE(10_000, 16);
  huge.writeUInt32BE(10_000, 20);

  const contents = [png, huge, png.subarray(0, 40)];

  useSandboxProvider({
    ...memoryProvider(),
    read: async () => contents.shift(),
  });

  const seen: string[] = [];

  script(
    toolCall('sandbox_read', { path: 'foo' }),
    toolCall('sandbox_read', { path: 'foo' }),
    toolCall('sandbox_read', { path: 'foo' }),
    shownImages(seen)
  );

  const id = await chat(headers, { content: 'bar' });

  expect({
    details: await toolDetails(headers, id),
    outputs: await toolOutputs(headers, id),
    seen,
  }).toEqual({
    details: [
      { path: 'foo', size: png.byteLength },
      { path: 'foo', size: png.byteLength },
      { path: 'foo', size: 40 },
    ],
    outputs: [
      `foo (image/png, ${png.byteLength} bytes)`,
      'foo is a picture too large to look at. Make a smaller copy with sandbox_exec and read that.',
      'foo is a binary file of 40 bytes. Save it to the library with sandbox_save to share it. It could not be shown because the picture is damaged.',
    ],
    seen: [`image/png ${png.toString('base64')}`],
  });
});

test('a page of a PDF is drawn on the computer and shown to the agent', async () => {
  const headers = await signIn();

  const dir = await mkdtemp(join(tmpdir(), 'lab-'));

  const python = `#!/bin/bash
case "$2" in
  'import pymupdf') exit 1 ;;
  pip) exit "$PIP_EXIT" ;;
esac
[ "$3" = "$NAME" ] || exit 1
echo pages=3
[ "$4" -gt 3 ] || /bin/cp "$PNG" "$5"
`;

  await writeFile(join(dir, 'python3'), python, { mode: 0o755 });
  await writeFile(join(dir, 'png'), png);

  const name = "$(touch foo)'.pdf";

  const environments = [
    { PATH: dir, PIP_EXIT: '0' },
    { PATH: dir, PIP_EXIT: '0' },
    { PATH: dir, PIP_EXIT: '1' },
    { PATH: '/missing', PIP_EXIT: '0' },
  ];

  const targets: string[] = [];

  useSandboxProvider({
    ...memoryProvider(),
    read: async (_computer, path) =>
      path.startsWith('/tmp/')
        ? Bun.file(path).bytes()
        : Buffer.from('%PDF-1.4'),
    remove: async (_computer, path) => {
      targets.push(path);

      await rm(path, { force: true });
    },
    run: async (_computer, { command, onOutput }) => {
      const { exitCode, stdout } = await Bun.$`/bin/bash -c ${command}`
        .cwd(dir)
        .env({ ...environments.shift(), NAME: name, PNG: join(dir, 'png') })
        .nothrow()
        .quiet();

      onOutput(stdout.toString());

      return { exitCode };
    },
  });

  const seen: string[] = [];

  script(
    toolCall('sandbox_read', { page: 2, path: name }),
    toolCall('sandbox_read', { page: 4, path: name }),
    toolCall('sandbox_read', { path: name }),
    toolCall('sandbox_read', { path: name }),
    shownImages(seen)
  );

  const id = await chat(headers, { content: 'bar' });

  const binary = `${name} is a binary file of 8 bytes. Save it to the library with sandbox_save to share it.`;

  expect({
    files: (await readdir(dir)).toSorted(),
    left: targets.filter((path) => existsSync(path)),
    outputs: await toolOutputs(headers, id),
    removed: targets.length,
    seen,
  }).toEqual({
    files: ['png', 'python3'],
    left: [],
    outputs: [
      `${name}\n\nPage 2 of 3`,
      `${binary} Page 4 could not be shown because the last page is 3.`,
      `${binary} Page 1 could not be shown because PyMuPDF could not be installed.`,
      `${binary} Page 1 could not be shown because the computer has no Python.`,
    ],
    removed: 4,
    seen: [`image/png ${png.toString('base64')}`],
  });
});

test('files too large to read or save are refused without loading them whole', async () => {
  const headers = await signIn();

  const limits: number[] = [];

  useSandboxProvider({
    ...memoryProvider(),
    read: async (_computer, _path, limit) => {
      limits.push(limit);

      return new Uint8Array(limit);
    },
  });

  script(
    toolCall('sandbox_read', { path: 'foo' }),
    toolCall('sandbox_save', { path: 'foo' }),
    fauxAssistantMessage('bar')
  );

  const id = await chat(headers, { content: 'baz' });

  expect({ limits, outputs: await toolOutputs(headers, id) }).toEqual({
    limits: [5_000_001, 100_000_001],
    outputs: [
      'foo is over 5000000 bytes, too large to read. Look at parts of it with sandbox_exec, for example with head or grep.',
      'foo is over 100000000 bytes, too large to save to the library.',
    ],
  });
});

test('reading a file stops at the limit', async () => {
  const state = { closed: false };

  async function* endless() {
    try {
      while (true) {
        yield new Uint8Array([1, 2, 3]);
      }
    } finally {
      state.closed = true;
    }
  }

  expect({ content: await readUpTo(endless(), 5), state }).toEqual({
    content: new Uint8Array([1, 2, 3, 1, 2]),
    state: { closed: true },
  });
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

  const running = (await call(headers, 'GET', '/computer')).body;

  const network = await call(headers, 'PATCH', '/computer', {
    network: 'none',
  });

  await call(headers, 'POST', '/computer/stop');

  const stopped = (await call(headers, 'GET', '/computer')).body.computer.state;

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/trash/conversation/${id}`);
  await Bun.sleep(10);

  const files = [...provider.files.keys()];

  await call(headers, 'DELETE', '/computer');

  const reset = (await call(headers, 'GET', '/computer')).body;

  const applied = [...provider.networks];

  await call(headers, 'PATCH', '/computer', { network: 'full' });

  expect({
    applied,
    files,
    network: network.body.network,
    reset,
    running,
    stopped,
  }).toEqual({
    applied: ['full', 'none'],
    files: [],
    network: 'none',
    reset: { computer: null, mac: null, network: 'none', provider: 'Foo' },
    running: {
      computer: { createdAt: '2026-01-01T00:00:00.000Z', state: 'running' },
      mac: null,
      network: 'full',
      provider: 'Foo',
    },
    stopped: 'stopped',
  });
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

test('a chat or project can’t be restored while it is deleted forever', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const project = body.project.id;

  const id = await chat(headers, { content: 'bar' });

  const inside = await chat(headers, { content: 'baz', projectId: project });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/projects/${project}`);

  const pending = [`conversation/${id}`, `project/${project}`];

  const restored = new Array<unknown>();

  useSandboxProvider({
    ...memoryProvider(),
    remove: async () => {
      restored.push(
        await call(headers, 'POST', `/trash/${pending.shift()}/restore`)
      );
    },
  });

  const purged = [
    await call(headers, 'DELETE', `/trash/conversation/${id}`),
    await call(headers, 'DELETE', `/trash/project/${project}`),
  ];

  const { body: listed } = await call(headers, 'GET', '/projects');

  const chats = [
    await call(headers, 'GET', `/conversations/${id}`),
    await call(headers, 'GET', `/conversations/${inside}`),
  ];

  expect({
    chats: chats.map(({ status }) => status),
    projects: listed.projects,
    purged,
    restored,
  }).toEqual({
    chats: [404, 404],
    projects: [],
    purged: [
      { body: { chats: [id] }, status: 200 },
      { body: { chats: [inside] }, status: 200 },
    ],
    restored: [
      { body: { error: 'Not in the Trash' }, status: 404 },
      { body: { error: 'Not in the Trash' }, status: 404 },
    ],
  });
});

test('restoring waits for a delete that is finishing', async () => {
  const headers = await signIn();

  const { body } = await call(headers, 'POST', '/projects', { name: 'foo' });

  const project = body.project.id;

  const id = await chat(headers, { content: 'bar' });

  await call(headers, 'DELETE', `/conversations/${id}`);
  await call(headers, 'DELETE', `/projects/${project}`);

  const { conversation, conversationDeletion, project: projects } = schema;

  const restoring = await db.transaction(async (tx) => {
    await tx
      .update(conversation)
      .set({ projectId: null })
      .where(eq(conversation.id, id));

    await tx.delete(projects).where(eq(projects.id, project));

    const pending = [`conversation/${id}`, `project/${project}`].map((path) =>
      call(headers, 'POST', `/trash/${path}/restore`)
    );

    await Bun.sleep(100);

    await tx.insert(conversationDeletion).values({ id });

    return { pending };
  });

  const statuses = (await Promise.all(restoring.pending)).map(
    ({ status }) => status
  );

  expect(statuses).toEqual([404, 404]);
});

async function useVercel() {
  await credentials.modify('vercel-sandbox', async () => ({
    env: { projectId: 'foo', teamId: 'bar' },
    key: 'baz',
    type: 'api_key',
  }));

  onTestFinished(() => credentials.delete('vercel-sandbox'));
}

test('a computer is created once, and turning its internet off meanwhile is not lost', async () => {
  const headers = await signIn();

  await useVercel();

  const [started, finished] = [
    Promise.withResolvers<void>(),
    Promise.withResolvers<void>(),
  ];

  const [created, updated] = [mock(), mock()];

  const state = { exists: false };

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    update: updated,
    writeFiles: async () => undefined,
  });

  Object.defineProperty(sandbox, 'keepLastSnapshots', { value: { count: 1 } });

  spyOn(Sandbox, 'get').mockRejectedValue(
    new APIError(new Response(null, { status: 404 }))
  );

  spyOn(Sandbox, 'getOrCreate').mockImplementation(async (params) => {
    if (!state.exists) {
      created(params?.networkPolicy);
      started.resolve();

      await finished.promise;
      await params?.onCreate?.(sandbox);

      state.exists = true;
    }

    return sandbox;
  });

  script(
    fauxAssistantMessage(
      ['bar', 'baz'].map((path) =>
        fauxToolCall('sandbox_write', { content: 'foo', path })
      ),
      { stopReason: 'toolUse' }
    ),
    fauxAssistantMessage('foo')
  );

  const chatting = chat(headers, { content: 'foo' });

  await started.promise;

  const changing = call(headers, 'PATCH', '/computer', { network: 'none' });

  await Bun.sleep(100);

  finished.resolve();

  await Promise.all([changing, chatting]);

  expect({
    created: created.mock.calls,
    updated: updated.mock.calls,
  }).toEqual({
    created: [['allow-all']],
    updated: [[{ networkPolicy: 'deny-all' }]],
  });
});

test('a computer is opened and updated with the internet access saved at that moment', async () => {
  const [created, updated] = [mock(), mock()];

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    update: updated,
    writeFiles: async () => undefined,
  });

  Object.defineProperty(sandbox, 'keepLastSnapshots', { value: { count: 1 } });

  const saved: { mode: NetworkMode } = { mode: 'none' };

  const provider = vercel({ projectId: 'foo', teamId: 'bar', token: 'baz' });

  const computer = { name: 'qux', networkMode: async () => saved.mode };

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);

  spyOn(Sandbox, 'getOrCreate').mockImplementation(async (params) => {
    created(params?.networkPolicy);

    await params?.onCreate?.(sandbox);

    return sandbox;
  });

  await provider.write(computer, 'foo', new Uint8Array());

  saved.mode = 'registries';

  const applying = provider.network(computer);

  saved.mode = 'full';

  await applying;

  expect({ created: created.mock.calls, updated: updated.mock.calls }).toEqual({
    created: [['deny-all']],
    updated: [[{ networkPolicy: 'allow-all' }]],
  });
});

test.skipIf(!Bun.which('timeout'))(
  'stopping a chat kills everything its command started',
  async () => {
    const headers = await signIn();

    await useVercel();

    const dir = await mkdtemp(join(tmpdir(), 'lab-'));

    const commands: unknown[] = [];

    const sandbox = Object.assign(Object.create(Sandbox.prototype), {
      runCommand: async ({
        args,
        cmd,
        signal,
        sudo = false,
        timeoutMs,
      }: {
        args: string[];
        cmd: string;
        signal: AbortSignal;
        sudo?: boolean;
        timeoutMs: number;
      }) => {
        commands.push({
          line: [cmd, ...args]
            .join(' ')
            .replaceAll(/lab-[0-9a-f-]{36}/g, 'lab-ID'),
          sudo,
          timeoutMs,
        });

        const child = Bun.spawn([cmd, ...args], { cwd: dir });

        const stopped = Promise.withResolvers<never>();

        signal.addEventListener('abort', () => stopped.reject(signal.reason));

        return {
          exitCode: await Promise.race([child.exited, stopped.promise]),
        };
      },
      update: async () => undefined,
    });

    Object.defineProperties(sandbox, {
      expiresAt: { value: new Date(Date.now() + 600_000) },
      keepLastSnapshots: { value: { count: 1 } },
    });

    spyOn(Sandbox, 'get').mockResolvedValue(sandbox);
    spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

    const command = 'true &\ntouch foo && (sleep 1; touch bar) | cat';

    script(toolCall('sandbox_exec', { command }));

    const { body } = await call(headers, 'POST', '/conversations', {
      content: 'baz',
    });

    const cwd = `chats/${body.id}`;

    while (!existsSync(join(dir, cwd, 'foo'))) {
      await Bun.sleep(20);
    }

    await call(headers, 'POST', `/conversations/${body.id}/abort`);
    await settle(body.id);
    await Bun.sleep(1_200);

    expect({ commands, files: await readdir(join(dir, cwd)) }).toEqual({
      commands: [
        {
          line: `timeout -s KILL 120 bash -lc echo $PPID > /tmp/lab-ID; trap 'rm -f /tmp/lab-ID' EXIT; mkdir -p '${cwd}' && cd '${cwd}' || exit 1\n${command}`,
          sudo: false,
          timeoutMs: 125_000,
        },
        {
          line: 'bash -c until [ -s /tmp/lab-ID ]; do sleep 0.1; done; kill -KILL -- -$(cat /tmp/lab-ID); rm -f /tmp/lab-ID',
          sudo: true,
          timeoutMs: 5_000,
        },
      ],
      files: ['foo'],
    });
  }
);

test('a computer outlives a long command, keeps one saved copy, and leaves none when reset', async () => {
  const headers = await signIn();

  await useVercel();

  const [extended, updated, deleted] = [mock(), mock(), mock()];

  const sandbox = Object.assign(Object.create(Sandbox.prototype), {
    delete: deleted,
    extendTimeout: extended,
    runCommand: async () => ({ exitCode: 0 }),
    update: updated,
  });

  Object.defineProperties(sandbox, {
    expiresAt: { get: () => new Date(Date.now() + 300_000) },
    keepLastSnapshots: { value: undefined },
  });

  spyOn(Sandbox, 'get').mockResolvedValue(sandbox);
  spyOn(Sandbox, 'getOrCreate').mockResolvedValue(sandbox);

  script(
    toolCall('sandbox_exec', { command: 'foo' }),
    toolCall('sandbox_exec', { command: 'foo', timeout: 1_800 }),
    fauxAssistantMessage('bar')
  );

  await chat(headers, { content: 'baz' });
  await call(headers, 'DELETE', '/computer');

  const retention = {
    keepLastSnapshots: { count: 1, expiration: 0 },
    snapshotExpiration: 0,
  };

  expect({
    deleted: deleted.mock.calls,
    extended: extended.mock.calls.map(([ms]) => Math.round(ms / 60_000)),
    updated: updated.mock.calls.filter(
      ([change]) => change.snapshotExpiration === 0
    ),
  }).toEqual({
    deleted: [[{ deleteOrphanSnapshots: true }]],
    extended: [26],
    updated: [[retention], [retention]],
  });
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
