import { expect, spyOn, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openCommands } from './commands';
import { openProcesses } from './processes';

test('ending a computer leaves finished commands alone', async () => {
  const home = {
    createdAt: new Date(),
    id: 0,
    path: mkdtempSync(join(tmpdir(), 'computer-')),
  };

  const commands = openCommands(openProcesses(false));

  const id = commands.start(home, {
    command: 'true',
    cwd: '.',
    env: {},
    timeoutMs: 10_000,
  });

  await Array.fromAsync(commands.follow(home, id) ?? []);

  const kill = spyOn(process, 'kill').mockReturnValue(true);

  commands.end(home);

  const { length } = kill.mock.calls;

  kill.mockRestore();

  expect(length).toBe(0);
});
