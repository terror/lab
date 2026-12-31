import { expect, test } from 'bun:test';

import app from '../app';
import { listCommands } from './commands';

const list = Bun.file(new URL('../../../cli/commands.json', import.meta.url));

test('the `lab` command has every command that Lab offers', async () => {
  const offered = JSON.parse(JSON.stringify(await listCommands(app)));

  if (process.env.LAB_WRITE_COMMANDS) {
    await list.write(`${JSON.stringify(offered, null, 2)}\n`);
  }

  expect(await list.json()).toEqual(offered);
});
