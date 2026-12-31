import { expect, spyOn, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openCommands } from './commands';
import { openProcesses } from './processes';

test('ending a computer signals finished commands only when people share a user', async () => {
  const home = {
    createdAt: new Date(),
    id: 0,
    path: mkdtempSync(join(tmpdir(), 'computer-')),
  };

  const signals = async (separate: boolean) => {
    const commands = openCommands({ ...openProcesses(false), separate });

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

    return length;
  };

  expect([await signals(true), await signals(false)]).toEqual([0, 1]);
});
