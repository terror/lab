import { expect, test } from 'bun:test';

import { restart } from '../../test/client';
import { stoppable } from './stoppable';

async function run(exitCode?: number) {
  const calls: string[] = [];

  const stopping = new AbortController();

  const running = stoppable(stopping.signal, {
    follow: (connection) =>
      exitCode === undefined
        ? new Promise((_resolve, reject) => {
            connection.addEventListener('abort', () =>
              reject(connection.reason)
            );
          })
        : Promise.resolve(exitCode),
    kill: async () => calls.push('kill'),
    release: async () => calls.push('release'),
  }).catch(String);

  if (exitCode === undefined) {
    stopping.abort(new Error('foo'));
  }

  return [await running, ...calls];
}

test('a command is killed when a person stops it, and left alone when Lab closes', async () => {
  const left: unknown[] = [];

  await restart(async () => {
    left.push(...(await run()));
  });

  expect({ finished: await run(0), left, stopped: await run() }).toEqual({
    finished: [0, 'release'],
    left: ['Error: foo'],
    stopped: ['Error: foo', 'kill', 'release'],
  });
});
