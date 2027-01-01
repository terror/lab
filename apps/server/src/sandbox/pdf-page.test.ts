import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { signIn } from '../../test/auth';
import { call, chat, stopsQuickly, toolOutputs } from '../../test/client';
import { memoryProvider, png, shownImages } from '../../test/computer';
import { script, toolCall } from '../../test/models';
import { useSandboxProvider } from './active-provider';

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

test('a page stopped while it is drawn leaves nothing behind', async () => {
  const headers = await signIn();

  const drawing = Promise.withResolvers<void>();

  const removed = Promise.withResolvers<string>();

  useSandboxProvider({
    ...memoryProvider(),
    read: async () => Buffer.from('%PDF-1.4'),
    remove: async (_computer, path) => removed.resolve(path),
    run: (_computer, { signal }) => {
      drawing.resolve();

      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason));
      });
    },
  });

  script(toolCall('sandbox_read', { path: 'foo' }));

  const { body } = await call(headers, 'POST', '/conversations', {
    content: 'bar',
  });

  await drawing.promise;

  await stopsQuickly(headers, body.id);

  expect(await removed.promise).toMatch(/^\/tmp\/lab-[\da-f-]{36}\.png$/);
});
