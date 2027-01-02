import { expect, test } from 'bun:test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { memoryProvider } from '../../test/computer';
import { viewPage } from './page-view';

const page = {
  documents: [{ path: 'pages/foo/document-1.pdf', url: 'https://foo/bar.pdf' }],
  frames: [{ text: 'bar', url: "https://foo/$(touch baz)'" }],
  picture: 'pages/foo/page.png',
  title: 'Foo',
};

const node = `#!/bin/bash
shift $(($# - 2))
echo "$1 $2" >> "$SEEN"
[ -e "$INSTALLED" ] || exit 4
echo "page=$(printf %s "$PAGE" | /usr/bin/base64 -w 0)"
`;

const dnf = `#!/bin/bash
exit 0
`;

const sudo = `#!/bin/bash
[ "$INSTALLS" = 1 ] || exit 1
/bin/touch "$INSTALLED"
`;

const npm = `#!/bin/bash
exit 0
`;

async function computer(installs: boolean, found = JSON.stringify(page)) {
  const dir = await mkdtemp(join(tmpdir(), 'lab-'));

  const programs = { dnf, node, npm, sudo };

  await Promise.all(
    Object.entries(programs).map(([name, program]) =>
      writeFile(join(dir, name), program, { mode: 0o755 })
    )
  );

  const seen = join(dir, 'seen');

  const provider = {
    ...memoryProvider(),
    run: async (
      _computer: unknown,
      {
        command,
        onOutput,
      }: { command: string; onOutput: (chunk: string) => void }
    ) => {
      const { exitCode, stdout } = await Bun.$`/bin/bash -c ${command}`
        .cwd(dir)
        .env({
          HOME: dir,
          INSTALLED: join(dir, 'installed'),
          INSTALLS: installs ? '1' : '0',
          PAGE: found,
          PATH: dir,
          SEEN: seen,
        })
        .nothrow()
        .quiet();

      onOutput(stdout.toString());

      return { exitCode };
    },
  };

  return {
    computer: {
      chat: 'chats/foo',
      name: 'foo',
      networkMode: async () => 'any' as const,
      ownerId: 'foo',
      provider,
      signal: undefined,
    },
    seen: async () => (await readFile(seen, 'utf8')).trim().split('\n'),
  };
}

test('a page is opened in a browser that is installed when missing', async () => {
  const address = "https://foo/$(touch baz)'";

  const { computer: installing, seen } = await computer(true);

  expect(await viewPage(installing, address)).toEqual(page);

  const [first, ...rest] = await seen();

  expect(first).toMatch(/^https:\/\/foo\/\$\(touch baz\)' pages\/[0-9a-f]{8}$/);
  expect(rest).toEqual(['--only-shell chromium', first ?? '']);

  expect(await viewPage(installing, address)).toEqual(page);
  expect(await seen()).toHaveLength(4);
});

test('a page stays unopened when no browser can be installed', async () => {
  const { computer: bare, seen } = await computer(false);

  expect(await viewPage(bare, 'https://foo/bar')).toBeUndefined();
  expect(await seen()).toHaveLength(1);
});

test('what a page printed is not taken for what the browser found', async () => {
  const { computer: odd } = await computer(true, '{"title":"Foo"}');

  await expect(viewPage(odd, 'https://foo/bar')).rejects.toThrow();
});
