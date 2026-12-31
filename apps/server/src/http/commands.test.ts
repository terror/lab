import { expect, test } from 'bun:test';

import { signIn } from '../../test/auth';
import { call, raw } from '../../test/client';
import app from '../app';
import { COMMANDS_VERSION, listCommands, routedCommands } from './commands';
import { withoutCommands } from './without-commands';

const list = Bun.file(new URL('../../../cli/commands.json', import.meta.url));

test('the `lab` command has every command that Lab offers', async () => {
  const offered = JSON.parse(JSON.stringify(await listCommands(app)));

  if (process.env.LAB_WRITE_COMMANDS) {
    await list.write(`${JSON.stringify(offered, null, 2)}\n`);
  }

  expect(await list.json()).toEqual(offered);
});

test('every route has a command or a reason not to have one', async () => {
  const listed = await routedCommands(app);

  const commanded = new Set(listed.map(({ route }) => route));

  const routes = new Set(
    app.routes
      .filter(
        ({ method, path }) => method !== 'ALL' && path.startsWith('/api/')
      )
      .map(({ method, path }) => `${method} ${path}`)
  );

  const explained = Object.values(withoutCommands).flat();

  expect({
    gone: explained.filter((route) => !routes.has(route)),
    missing: [...routes].filter(
      (route) => !commanded.has(route) && !explained.includes(route)
    ),
    needless: explained.filter((route) => commanded.has(route)),
    twice: explained.filter((route, i) => explained.indexOf(route) !== i),
  }).toEqual({ gone: [], missing: [], needless: [], twice: [] });
});

test('people who are signed in can list the commands', async () => {
  const headers = await signIn();

  const anonymous = await raw(new Headers(), '/commands');

  const { body } = await call(headers, 'GET', '/commands');

  expect({ anonymous: anonymous.status, body }).toEqual({
    anonymous: 401,
    body: { commands: await list.json(), version: COMMANDS_VERSION },
  });
});
